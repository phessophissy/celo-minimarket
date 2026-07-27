// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import "@openzeppelin/contracts/token/ERC721/extensions/ERC721Burnable.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/utils/Strings.sol";
import "@openzeppelin/contracts/utils/Base64.sol";

/**
 * @title CeloMiniMarket
 * @notice Production marketplace: lean on-chain storage, cUSD payments, paginated reads.
 *
 * Storage design:
 * - Product mapping is source of truth for market state (price, active, sold, vendor).
 * - Media is referenced by URI (IPFS/HTTPS), never stored as base64 blobs.
 * - String fields have hard size caps to bound gas and prevent storage griefing.
 * - Listing enumeration is paginated; unbounded full-array returns are not used.
 * - NFT tokenURI is a compact on-chain JSON data URI derived from stored fields.
 * - Payments use immutable ERC-20 (cUSD on Celo) via SafeERC20 + ReentrancyGuard.
 */
contract CeloMiniMarket is ERC721, ERC721URIStorage, ERC721Burnable, ReentrancyGuard {
    using Strings for uint256;
    using SafeERC20 for IERC20;

    // ── Size caps (gas-bounded storage) ─────────────────────────────────────
    uint256 public constant MAX_NAME_LENGTH = 64;
    uint256 public constant MAX_DESCRIPTION_LENGTH = 512;
    uint256 public constant MAX_IMAGE_URI_LENGTH = 512;
    uint256 public constant MAX_PAGE_SIZE = 50;

    /**
     * @dev Packed market state. vendor + priceWei share slot 0 (20+12).
     * createdAt + active + sold pack into slot 1. Dynamic strings follow.
     * tokenId is the mapping key — not stored again inside the struct.
     */
    struct Product {
        address vendor; // 20 bytes
        uint96 priceWei; // 12 bytes — cUSD smallest units (18 decimals)
        uint64 createdAt; // listing timestamp
        bool active;
        bool sold;
        string name;
        string description;
        string imageURI; // IPFS/HTTPS URI only — not raw image bytes
    }

    // View DTO includes tokenId for clients (not stored in Product).
    struct ProductView {
        uint256 tokenId;
        address vendor;
        string name;
        uint256 priceWei;
        string description;
        string imageURI;
        bool active;
        bool sold;
        uint64 createdAt;
    }

    event ProductAdded(
        uint256 indexed tokenId,
        address indexed vendor,
        string name,
        uint256 priceWei,
        string imageURI
    );
    event ProductStatusToggled(uint256 indexed tokenId, bool active);
    event ProductPurchased(
        uint256 indexed tokenId,
        address indexed buyer,
        address indexed vendor,
        uint256 price
    );

    IERC20 public immutable paymentToken;

    uint256 private _tokenIdCounter;
    mapping(uint256 => Product) private _products;
    uint256[] private _allTokenIds;

    // Secondary index: active listings for O(page) reads without scanning sold/inactive.
    uint256[] private _activeTokenIds;
    mapping(uint256 => uint256) private _activeIndexPlusOne; // 1-based; 0 = not active

    error NameRequired();
    error NameTooLong();
    error DescriptionTooLong();
    error ImageURIRequired();
    error ImageURITooLong();
    error InvalidPrice();
    error ProductNotFound();
    error ProductNotActive();
    error ProductAlreadySold();
    error OnlyVendor();
    error InvalidPage();
    error ZeroAddress();

    constructor(address paymentToken_) ERC721("CeloMiniMarketProduct", "CMMP") {
        if (paymentToken_ == address(0)) revert ZeroAddress();
        paymentToken = IERC20(paymentToken_);
    }

    // ════════════════════════════════════════════════════════════════════════
    // WRITE PATHS
    // ════════════════════════════════════════════════════════════════════════

    /**
     * @notice List a product as an NFT. Caller becomes the vendor.
     * @param name Product title (1..MAX_NAME_LENGTH)
     * @param priceWei Price in payment token smallest units (must fit uint96)
     * @param description Short description (0..MAX_DESCRIPTION_LENGTH)
     * @param imageURI Content-addressed or HTTPS image URI (not base64 data)
     */
    function addProduct(
        string calldata name,
        uint256 priceWei,
        string calldata description,
        string calldata imageURI
    ) external returns (uint256 tokenId) {
        uint256 nameLen = bytes(name).length;
        if (nameLen == 0) revert NameRequired();
        if (nameLen > MAX_NAME_LENGTH) revert NameTooLong();
        if (bytes(description).length > MAX_DESCRIPTION_LENGTH) revert DescriptionTooLong();
        uint256 uriLen = bytes(imageURI).length;
        if (uriLen == 0) revert ImageURIRequired();
        if (uriLen > MAX_IMAGE_URI_LENGTH) revert ImageURITooLong();
        if (priceWei == 0 || priceWei > type(uint96).max) revert InvalidPrice();

        tokenId = _tokenIdCounter;
        unchecked {
            _tokenIdCounter = tokenId + 1;
        }

        _safeMint(msg.sender, tokenId);

        string memory tokenURI_ = _generateTokenURI(tokenId, name, description, imageURI);
        _setTokenURI(tokenId, tokenURI_);

        _products[tokenId] = Product({
            vendor: msg.sender,
            priceWei: uint96(priceWei),
            createdAt: uint64(block.timestamp),
            active: true,
            sold: false,
            name: name,
            description: description,
            imageURI: imageURI
        });

        _allTokenIds.push(tokenId);
        _addToActiveIndex(tokenId);

        emit ProductAdded(tokenId, msg.sender, name, priceWei, imageURI);
    }

    /**
     * @notice Buy an active listing. Requires prior ERC-20 allowance to this contract.
     * @dev CEI + nonReentrant. NFT is burned on sale (single-use listing token).
     */
    function purchaseProduct(uint256 tokenId) external nonReentrant {
        Product storage product = _products[tokenId];
        if (product.vendor == address(0)) revert ProductNotFound();
        if (product.sold) revert ProductAlreadySold();
        if (!product.active) revert ProductNotActive();

        address vendor = product.vendor;
        uint256 price = product.priceWei;

        // Effects before interactions
        product.sold = true;
        product.active = false;
        _removeFromActiveIndex(tokenId);

        // Interaction: pull cUSD from buyer to vendor
        paymentToken.safeTransferFrom(msg.sender, vendor, price);

        _burn(tokenId);

        emit ProductPurchased(tokenId, msg.sender, vendor, price);
    }

    /**
     * @notice Vendor activates or deactivates an unsold listing.
     */
    function toggleProduct(uint256 tokenId, bool active) external {
        Product storage product = _products[tokenId];
        if (product.vendor != msg.sender) revert OnlyVendor();
        if (product.sold) revert ProductAlreadySold();
        if (product.active == active) {
            return;
        }

        product.active = active;
        if (active) {
            _addToActiveIndex(tokenId);
        } else {
            _removeFromActiveIndex(tokenId);
        }

        emit ProductStatusToggled(tokenId, active);
    }

    // ════════════════════════════════════════════════════════════════════════
    // READ PATHS (paginated / bounded)
    // ════════════════════════════════════════════════════════════════════════

    function productsCount() external view returns (uint256) {
        return _allTokenIds.length;
    }

    function activeProductsCount() external view returns (uint256) {
        return _activeTokenIds.length;
    }

    /**
     * @notice Full product record. Prefer this + ID pages over bulk product dumps.
     */
    function getProduct(uint256 tokenId)
        external
        view
        returns (
            uint256,
            address,
            string memory,
            uint256,
            string memory,
            string memory,
            bool,
            bool
        )
    {
        Product storage p = _products[tokenId];
        if (p.vendor == address(0)) revert ProductNotFound();
        return (tokenId, p.vendor, p.name, p.priceWei, p.description, p.imageURI, p.active, p.sold);
    }

    /**
     * @notice Extended product view including createdAt.
     */
    function getProductView(uint256 tokenId) external view returns (ProductView memory view_) {
        Product storage p = _products[tokenId];
        if (p.vendor == address(0)) revert ProductNotFound();
        view_ = ProductView({
            tokenId: tokenId,
            vendor: p.vendor,
            name: p.name,
            priceWei: p.priceWei,
            description: p.description,
            imageURI: p.imageURI,
            active: p.active,
            sold: p.sold,
            createdAt: p.createdAt
        });
    }

    /**
     * @notice Paginated active product IDs (lightweight for indexers / clients).
     * @param offset Start index into the active set
     * @param limit Max IDs to return (capped at MAX_PAGE_SIZE)
     */
    function getActiveProductIds(uint256 offset, uint256 limit)
        external
        view
        returns (uint256[] memory ids)
    {
        uint256 total = _activeTokenIds.length;
        if (offset > total) revert InvalidPage();
        if (limit == 0 || limit > MAX_PAGE_SIZE) {
            limit = MAX_PAGE_SIZE;
        }
        uint256 end = offset + limit;
        if (end > total) {
            end = total;
        }
        uint256 n = end - offset;
        ids = new uint256[](n);
        for (uint256 i = 0; i < n; ) {
            ids[i] = _activeTokenIds[offset + i];
            unchecked {
                ++i;
            }
        }
    }

    /**
     * @notice Paginated active products (bounded return size for production RPC gas).
     * @dev Prefer getActiveProductIds + getProduct for maximum control.
     *      Zero limit defaults to MAX_PAGE_SIZE. Empty active set returns empty array.
     */
    function getActiveProducts(uint256 offset, uint256 limit)
        external
        view
        returns (ProductView[] memory out)
    {
        uint256 total = _activeTokenIds.length;
        if (offset > total) revert InvalidPage();
        if (limit == 0 || limit > MAX_PAGE_SIZE) {
            limit = MAX_PAGE_SIZE;
        }
        uint256 end = offset + limit;
        if (end > total) {
            end = total;
        }
        uint256 n = end - offset;
        out = new ProductView[](n);
        for (uint256 i = 0; i < n; ) {
            uint256 tokenId = _activeTokenIds[offset + i];
            Product storage p = _products[tokenId];
            out[i] = ProductView({
                tokenId: tokenId,
                vendor: p.vendor,
                name: p.name,
                priceWei: p.priceWei,
                description: p.description,
                imageURI: p.imageURI,
                active: p.active,
                sold: p.sold,
                createdAt: p.createdAt
            });
            unchecked {
                ++i;
            }
        }
    }

    /**
     * @notice Backward-compatible helper: first page of active products (max 50).
     * @dev Prefer explicit pagination in production clients.
     */
    function getActiveProducts() external view returns (ProductView[] memory out) {
        uint256 total = _activeTokenIds.length;
        uint256 n = total > MAX_PAGE_SIZE ? MAX_PAGE_SIZE : total;
        out = new ProductView[](n);
        for (uint256 i = 0; i < n; ) {
            uint256 tokenId = _activeTokenIds[i];
            Product storage p = _products[tokenId];
            out[i] = ProductView({
                tokenId: tokenId,
                vendor: p.vendor,
                name: p.name,
                priceWei: p.priceWei,
                description: p.description,
                imageURI: p.imageURI,
                active: p.active,
                sold: p.sold,
                createdAt: p.createdAt
            });
            unchecked {
                ++i;
            }
        }
    }

    // ════════════════════════════════════════════════════════════════════════
    // INTERNAL INDEX MAINTENANCE (swap-and-pop)
    // ════════════════════════════════════════════════════════════════════════

    function _addToActiveIndex(uint256 tokenId) private {
        if (_activeIndexPlusOne[tokenId] != 0) return;
        _activeTokenIds.push(tokenId);
        _activeIndexPlusOne[tokenId] = _activeTokenIds.length; // 1-based
    }

    function _removeFromActiveIndex(uint256 tokenId) private {
        uint256 indexPlusOne = _activeIndexPlusOne[tokenId];
        if (indexPlusOne == 0) return;

        uint256 index = indexPlusOne - 1;
        uint256 lastIndex = _activeTokenIds.length - 1;

        if (index != lastIndex) {
            uint256 lastTokenId = _activeTokenIds[lastIndex];
            _activeTokenIds[index] = lastTokenId;
            _activeIndexPlusOne[lastTokenId] = index + 1;
        }

        _activeTokenIds.pop();
        delete _activeIndexPlusOne[tokenId];
    }

    // ════════════════════════════════════════════════════════════════════════
    // METADATA
    // ════════════════════════════════════════════════════════════════════════

    function _generateTokenURI(
        uint256 tokenId,
        string memory name,
        string memory description,
        string memory imageURI
    ) private pure returns (string memory) {
        // Escape user strings so metadata JSON stays valid (prevents injection).
        string memory json = string(
            abi.encodePacked(
                '{"name":"',
                _escapeJSON(name),
                '","description":"',
                _escapeJSON(description),
                '","image":"',
                _escapeJSON(imageURI),
                '","attributes":[{"trait_type":"Product ID","value":"',
                tokenId.toString(),
                '"}]}'
            )
        );

        return string(abi.encodePacked("data:application/json;base64,", Base64.encode(bytes(json))));
    }

    /**
     * @dev Minimal JSON string escape for on-chain metadata safety.
     */
    function _escapeJSON(string memory input) private pure returns (string memory) {
        bytes memory b = bytes(input);
        uint256 extra;
        for (uint256 i = 0; i < b.length; ) {
            bytes1 c = b[i];
            if (c == '"' || c == "\\" || c == "\n" || c == "\r" || c == "\t") {
                unchecked {
                    ++extra;
                }
            }
            unchecked {
                ++i;
            }
        }
        if (extra == 0) return input;

        bytes memory out = new bytes(b.length + extra);
        uint256 j;
        for (uint256 i = 0; i < b.length; ) {
            bytes1 c = b[i];
            if (c == '"') {
                out[j++] = "\\";
                out[j++] = '"';
            } else if (c == "\\") {
                out[j++] = "\\";
                out[j++] = "\\";
            } else if (c == "\n") {
                out[j++] = "\\";
                out[j++] = "n";
            } else if (c == "\r") {
                out[j++] = "\\";
                out[j++] = "r";
            } else if (c == "\t") {
                out[j++] = "\\";
                out[j++] = "t";
            } else {
                out[j++] = c;
            }
            unchecked {
                ++i;
            }
        }
        return string(out);
    }

    // ── ERC721 overrides ────────────────────────────────────────────────────

    function tokenURI(uint256 tokenId)
        public
        view
        override(ERC721, ERC721URIStorage)
        returns (string memory)
    {
        return super.tokenURI(tokenId);
    }

    function supportsInterface(bytes4 interfaceId)
        public
        view
        override(ERC721, ERC721URIStorage)
        returns (bool)
    {
        return super.supportsInterface(interfaceId);
    }
}
