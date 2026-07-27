import hre from "hardhat";
const { ethers } = hre;

/**
 * Deploy MockERC20 (cUSD stand-in) + CeloMiniMarket wired to it.
 * @returns {{ market, cusd }}
 */
export async function deployMarket() {
  const Mock = await ethers.getContractFactory("MockERC20");
  const cusd = await Mock.deploy("Celo Dollar", "cUSD");
  await cusd.waitForDeployment();

  const Market = await ethers.getContractFactory(
    "contracts/CeloMiniMarket.sol:CeloMiniMarket"
  );
  const market = await Market.deploy(await cusd.getAddress());
  await market.waitForDeployment();

  return { market, cusd };
}

export async function addSampleProduct(market, signer, overrides) {
  overrides = overrides || {};
  const name = overrides.name || "Test Product";
  const price = overrides.price || ethers.parseUnits("1.0", 18);
  const description = overrides.description || "A test product description";
  const imageURI =
    overrides.imageURI ||
    overrides.imageData ||
    "ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi";
  return market.connect(signer).addProduct(name, price, description, imageURI);
}

/**
 * Fund buyer with cUSD and approve the market for purchases.
 */
export async function fundAndApprove(cusd, buyer, market, amount) {
  await cusd.mint(buyer.address, amount);
  await cusd.connect(buyer).approve(await market.getAddress(), amount);
}

export function parseProductTuple(tuple) {
  return {
    tokenId: tuple[0],
    vendor: tuple[1],
    name: tuple[2],
    priceWei: tuple[3],
    description: tuple[4],
    imageURI: tuple[5],
    imageData: tuple[5],
    active: tuple[6],
    sold: tuple[7],
  };
}
