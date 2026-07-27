import { expect } from "chai";
import hre from "hardhat";
import { deployMarket } from "./helpers.js";
const { ethers } = hre;

describe("CeloMiniMarket - Deployment", function () {
  let market, cusd;

  beforeEach(async function () {
    ({ market, cusd } = await deployMarket());
  });

  it("should deploy with correct name and symbol", async function () {
    expect(await market.name()).to.equal("CeloMiniMarketProduct");
    expect(await market.symbol()).to.equal("CMMP");
  });

  it("should start with zero products", async function () {
    expect(await market.productsCount()).to.equal(0);
    expect(await market.activeProductsCount()).to.equal(0);
  });

  it("should return empty array for active products", async function () {
    const active = await market["getActiveProducts()"]();
    expect(active.length).to.equal(0);
  });

  it("should wire immutable payment token", async function () {
    expect(await market.paymentToken()).to.equal(await cusd.getAddress());
  });

  it("should reject zero payment token", async function () {
    const Market = await ethers.getContractFactory(
      "contracts/CeloMiniMarket.sol:CeloMiniMarket"
    );
    await expect(Market.deploy(ethers.ZeroAddress)).to.be.revertedWithCustomError(
      market,
      "ZeroAddress"
    );
  });

  it("should support ERC721 interface", async function () {
    const ERC721_ID = "0x80ac58cd";
    expect(await market.supportsInterface(ERC721_ID)).to.be.true;
  });

  it("should support ERC721Metadata interface", async function () {
    const META_ID = "0x5b5e139f";
    expect(await market.supportsInterface(META_ID)).to.be.true;
  });

  it("should expose production size caps", async function () {
    expect(await market.MAX_NAME_LENGTH()).to.equal(64);
    expect(await market.MAX_DESCRIPTION_LENGTH()).to.equal(512);
    expect(await market.MAX_IMAGE_URI_LENGTH()).to.equal(512);
    expect(await market.MAX_PAGE_SIZE()).to.equal(50);
  });
});
