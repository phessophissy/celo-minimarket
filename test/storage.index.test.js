import { expect } from "chai";
import hre from "hardhat";
import {
  deployMarket,
  addSampleProduct,
  fundAndApprove,
} from "./helpers.js";

const { ethers } = hre;

/**
 * Focused tests for production active-index maintenance (swap-and-pop).
 */
describe("CeloMiniMarket - Active index storage", function () {
  let market, cusd, vendor, buyer;

  beforeEach(async function () {
    [, vendor, buyer] = await ethers.getSigners();
    ({ market, cusd } = await deployMarket());
  });

  it("should keep index consistent after middle removal", async function () {
    for (let i = 0; i < 4; i++) {
      await addSampleProduct(market, vendor, { name: "P" + i });
    }
    await market.connect(vendor).toggleProduct(1, false);
    expect(await market.activeProductsCount()).to.equal(3);

    const ids = (await market.getActiveProductIds(0, 10)).map((x) => Number(x));
    expect(ids).to.not.include(1);
    expect(ids.length).to.equal(3);

    await market.connect(vendor).toggleProduct(1, true);
    expect(await market.activeProductsCount()).to.equal(4);
  });

  it("should not duplicate index on double activate", async function () {
    await addSampleProduct(market, vendor);
    await market.connect(vendor).toggleProduct(0, true);
    expect(await market.activeProductsCount()).to.equal(1);
  });

  it("should clear index after purchase", async function () {
    const price = ethers.parseUnits("1", 18);
    await addSampleProduct(market, vendor, { price });
    await addSampleProduct(market, vendor, { price, name: "Other" });
    await fundAndApprove(cusd, buyer, market, price * 2n);
    await market.connect(buyer).purchaseProduct(0);
    const ids = (await market.getActiveProductIds(0, 10)).map((x) => Number(x));
    expect(ids).to.deep.equal([1]);
  });
});
