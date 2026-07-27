import { expect } from "chai";
import hre from "hardhat";
import {
  deployMarket,
  addSampleProduct,
  fundAndApprove,
  parseProductTuple,
} from "./helpers.js";

const { ethers } = hre;

describe("CeloMiniMarket - purchaseProduct", function () {
  let market, cusd, vendor1, buyer;
  let PRICE;

  beforeEach(async function () {
    PRICE = ethers.parseUnits("1.0", 18);
    [, vendor1, buyer] = await ethers.getSigners();
    ({ market, cusd } = await deployMarket());
    await addSampleProduct(market, vendor1, { price: PRICE });
    await fundAndApprove(cusd, buyer, market, PRICE * 10n);
  });

  it("should complete purchase with cUSD", async function () {
    await market.connect(buyer).purchaseProduct(0);
    const product = parseProductTuple(await market.getProduct(0));
    expect(product.sold).to.be.true;
    expect(product.active).to.be.false;
  });

  it("should emit ProductPurchased event", async function () {
    await expect(market.connect(buyer).purchaseProduct(0))
      .to.emit(market, "ProductPurchased")
      .withArgs(0, buyer.address, vendor1.address, PRICE);
  });

  it("should transfer cUSD to vendor", async function () {
    const before = await cusd.balanceOf(vendor1.address);
    await market.connect(buyer).purchaseProduct(0);
    const after = await cusd.balanceOf(vendor1.address);
    expect(after - before).to.equal(PRICE);
  });

  it("should debit buyer cUSD", async function () {
    const before = await cusd.balanceOf(buyer.address);
    await market.connect(buyer).purchaseProduct(0);
    const after = await cusd.balanceOf(buyer.address);
    expect(before - after).to.equal(PRICE);
  });

  it("should revert for non-existent product", async function () {
    await expect(market.connect(buyer).purchaseProduct(999)).to.be.revertedWithCustomError(
      market,
      "ProductNotFound"
    );
  });

  it("should revert for inactive product", async function () {
    await market.connect(vendor1).toggleProduct(0, false);
    await expect(market.connect(buyer).purchaseProduct(0)).to.be.revertedWithCustomError(
      market,
      "ProductNotActive"
    );
  });

  it("should revert for already sold product", async function () {
    await market.connect(buyer).purchaseProduct(0);
    await expect(market.connect(buyer).purchaseProduct(0)).to.be.revertedWithCustomError(
      market,
      "ProductAlreadySold"
    );
  });

  it("should revert without allowance", async function () {
    const [, , , other] = await ethers.getSigners();
    await cusd.mint(other.address, PRICE);
    await expect(market.connect(other).purchaseProduct(0)).to.be.reverted;
  });

  it("should burn NFT after purchase", async function () {
    await market.connect(buyer).purchaseProduct(0);
    await expect(market.ownerOf(0)).to.be.reverted;
  });

  it("should remove sold product from active index", async function () {
    await market.connect(buyer).purchaseProduct(0);
    expect(await market.activeProductsCount()).to.equal(0);
    const active = await market["getActiveProducts()"]();
    expect(active.length).to.equal(0);
  });
});
