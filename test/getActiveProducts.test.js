import { expect } from "chai";
import hre from "hardhat";
import {
  deployMarket,
  addSampleProduct,
  fundAndApprove,
} from "./helpers.js";

const { ethers } = hre;

describe("CeloMiniMarket - getActiveProducts (paginated storage reads)", function () {
  let market, cusd, vendor1, vendor2, buyer;

  beforeEach(async function () {
    [, vendor1, vendor2, buyer] = await ethers.getSigners();
    ({ market, cusd } = await deployMarket());
  });

  it("should return all active products (zero-arg first page)", async function () {
    await addSampleProduct(market, vendor1, { name: "P1" });
    await addSampleProduct(market, vendor2, { name: "P2" });
    const active = await market["getActiveProducts()"]();
    expect(active.length).to.equal(2);
  });

  it("should exclude deactivated products", async function () {
    await addSampleProduct(market, vendor1, { name: "P1" });
    await addSampleProduct(market, vendor2, { name: "P2" });
    await market.connect(vendor1).toggleProduct(0, false);
    const active = await market["getActiveProducts()"]();
    expect(active.length).to.equal(1);
    expect(active[0].name).to.equal("P2");
  });

  it("should exclude sold products", async function () {
    const price = ethers.parseUnits("1.0", 18);
    await addSampleProduct(market, vendor1, { name: "P1", price });
    await addSampleProduct(market, vendor2, { name: "P2", price });
    await fundAndApprove(cusd, buyer, market, price);
    await market.connect(buyer).purchaseProduct(0);
    const active = await market["getActiveProducts()"]();
    expect(active.length).to.equal(1);
    expect(active[0].name).to.equal("P2");
  });

  it("should paginate active products", async function () {
    for (let i = 0; i < 5; i++) {
      await addSampleProduct(market, vendor1, { name: "P" + i });
    }
    const page0 = await market["getActiveProducts(uint256,uint256)"](0, 2);
    const page1 = await market["getActiveProducts(uint256,uint256)"](2, 2);
    const page2 = await market["getActiveProducts(uint256,uint256)"](4, 2);
    expect(page0.length).to.equal(2);
    expect(page1.length).to.equal(2);
    expect(page2.length).to.equal(1);
  });

  it("should return active product IDs for lightweight indexing", async function () {
    await addSampleProduct(market, vendor1);
    await addSampleProduct(market, vendor2);
    const ids = await market.getActiveProductIds(0, 10);
    expect(ids.map((x) => Number(x))).to.deep.equal([0, 1]);
  });

  it("should revert on offset past end", async function () {
    await addSampleProduct(market, vendor1);
    await expect(
      market["getActiveProducts(uint256,uint256)"](5, 10)
    ).to.be.revertedWithCustomError(market, "InvalidPage");
  });

  it("should cap page size at MAX_PAGE_SIZE", async function () {
    const page = await market["getActiveProducts(uint256,uint256)"](0, 999);
    expect(page.length).to.equal(0);
  });
});
