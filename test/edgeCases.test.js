import { expect } from "chai";
import hre from "hardhat";
import { deployMarket, addSampleProduct } from "./helpers.js";
const { ethers } = hre;

describe("CeloMiniMarket - Edge Cases", function () {
  let market, vendor1;

  beforeEach(async function () {
    [, vendor1] = await ethers.getSigners();
    ({ market } = await deployMarket());
  });

  it("should accept max-length product names", async function () {
    const maxName = "A".repeat(64);
    const price = ethers.parseUnits("1.0", 18);
    await market.connect(vendor1).addProduct(maxName, price, "desc", "ipfs://img");
    const product = await market.getProduct(0);
    expect(product[2]).to.equal(maxName);
  });

  it("should reject oversized product names", async function () {
    const longName = "A".repeat(256);
    const price = ethers.parseUnits("1.0", 18);
    await expect(
      market.connect(vendor1).addProduct(longName, price, "desc", "ipfs://img")
    ).to.be.revertedWithCustomError(market, "NameTooLong");
  });

  it("should handle 1 wei price", async function () {
    await market.connect(vendor1).addProduct("Cheap", 1, "desc", "ipfs://img");
    const product = await market.getProduct(0);
    expect(product[3]).to.equal(1);
  });

  it("should handle large prices within uint96", async function () {
    const big = ethers.parseUnits("1000000", 18);
    await market.connect(vendor1).addProduct("Expensive", big, "desc", "ipfs://img");
    const product = await market.getProduct(0);
    expect(product[3]).to.equal(big);
  });

  it("should allow vendor to list multiple products", async function () {
    for (let i = 0; i < 5; i++) {
      await addSampleProduct(market, vendor1, { name: "Product " + i });
    }
    expect(await market.productsCount()).to.equal(5);
    expect(await market.activeProductsCount()).to.equal(5);
  });

  it("should escape quotes in tokenURI metadata", async function () {
    const price = ethers.parseUnits("1.0", 18);
    await market
      .connect(vendor1)
      .addProduct('Say "hi"', price, "Line\nbreak", "https://example.com/a.png");
    const uri = await market.tokenURI(0);
    expect(uri).to.match(/^data:application\/json;base64,/);
    const b64 = uri.split(",")[1];
    const json = Buffer.from(b64, "base64").toString("utf8");
    const parsed = JSON.parse(json);
    expect(parsed.name).to.equal('Say "hi"');
    expect(parsed.description).to.equal("Line\nbreak");
  });
});
