import { expect } from "chai";
import hre from "hardhat";
import { deployMarket, addSampleProduct, parseProductTuple } from "./helpers.js";
const { ethers } = hre;

describe("CeloMiniMarket - toggleProduct", function () {
  let market, vendor1, vendor2;

  beforeEach(async function () {
    [, vendor1, vendor2] = await ethers.getSigners();
    ({ market } = await deployMarket());
    await addSampleProduct(market, vendor1);
  });

  it("should allow vendor to deactivate product", async function () {
    await market.connect(vendor1).toggleProduct(0, false);
    const product = parseProductTuple(await market.getProduct(0));
    expect(product.active).to.be.false;
    expect(await market.activeProductsCount()).to.equal(0);
  });

  it("should allow vendor to reactivate product", async function () {
    await market.connect(vendor1).toggleProduct(0, false);
    await market.connect(vendor1).toggleProduct(0, true);
    const product = parseProductTuple(await market.getProduct(0));
    expect(product.active).to.be.true;
    expect(await market.activeProductsCount()).to.equal(1);
  });

  it("should emit ProductStatusToggled event", async function () {
    await expect(market.connect(vendor1).toggleProduct(0, false))
      .to.emit(market, "ProductStatusToggled")
      .withArgs(0, false);
  });

  it("should revert when non-vendor toggles", async function () {
    await expect(
      market.connect(vendor2).toggleProduct(0, false)
    ).to.be.revertedWithCustomError(market, "OnlyVendor");
  });

  it("should hide deactivated from active list", async function () {
    await market.connect(vendor1).toggleProduct(0, false);
    const active = await market["getActiveProducts()"]();
    expect(active.length).to.equal(0);
  });
});
