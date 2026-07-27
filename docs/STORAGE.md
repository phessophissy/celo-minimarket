# Production Storage Design

## Principles

1. **On-chain stores market truth only** — vendor, price, active/sold, short text, image URI.
2. **Never store media bytes on-chain** — use `ipfs://` or `https://` pointers (≤ 512 chars).
3. **Bounded reads** — pagination + active index; no unbounded full-table scans.
4. **Payments in cUSD (ERC-20)** — matches product UX; uses `SafeERC20` + `ReentrancyGuard`.
5. **Client cache is advisory** — versioned `localStorage` with TTL; chain is source of truth.

## On-chain layout

| Slot / structure | Contents |
|------------------|----------|
| `mapping(uint256 => Product)` | Packed `vendor`+`priceWei`; `createdAt`+flags; dynamic strings |
| `_allTokenIds` | Full enumeration (historical) |
| `_activeTokenIds` + `_activeIndexPlusOne` | O(1) add/remove active set (swap-and-pop) |
| ERC721 URI storage | Compact base64 JSON data URI (escaped strings) |

### Product fields

- `vendor` (address) + `priceWei` (uint96) — packed
- `createdAt` (uint64), `active`, `sold`
- `name` ≤ 64 bytes
- `description` ≤ 512 bytes
- `imageURI` ≤ 512 bytes

`tokenId` is the mapping key and is **not** duplicated inside the struct.

## Read API

| Function | Use |
|----------|-----|
| `activeProductsCount()` | Total active listings |
| `getActiveProductIds(offset, limit)` | Lightweight pages of IDs |
| `getActiveProducts(offset, limit)` | Product pages (max 50) |
| `getActiveProducts()` | First page only (compat) |
| `getProduct(tokenId)` / `getProductView` | Single product |

## Write API

| Function | Notes |
|----------|-------|
| `addProduct(name, priceWei, description, imageURI)` | Mints NFT, indexes active |
| `toggleProduct(tokenId, active)` | Vendor only; updates active index |
| `purchaseProduct(tokenId)` | Requires cUSD allowance; burns NFT |

## Frontend storage

- `frontend/src/utils/storage.js` — versioned keys (`cmm:v1:*`), TTL, draft autosave
- `frontend/src/utils/productLoader.js` — paginated fetch + cache + cUSD purchase helper
- Drafts never persist `data:` base64 images

## Deployment

```bash
# Mainnet cUSD is default on --network celo
npx hardhat run scripts/deploy.js --network celo
```

After deploy: copy address to `VITE_MARKET_ADDRESS` and refresh `frontend/src/abi/CeloMiniMarket.json` from artifacts.

## Migration notes

This storage model is **not ABI-compatible** with the previous native-CELO / unbounded `getActiveProducts()` contract. Redeploy and point the frontend at the new address.
