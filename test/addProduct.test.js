import { expect } from "chai";
import hre from "hardhat";
import { deployMarket, addSampleProduct, parseProductTuple } from "./helpers.js";
const { ethers } = hre;

describe("CeloMiniMarket - addProduct", function () {
  let market, vendor1;

  beforeEach(async function () {
    [, vendor1] = await ethers.getSigners();
    ({ market } = await deployMarket());
  });

  it("should add a product and increment count", async function () {
    await addSampleProduct(market, vendor1);
    expect(await market.productsCount()).to.equal(1);
    expect(await market.activeProductsCount()).to.equal(1);
  });

  it("should assign sequential token IDs", async function () {
    await addSampleProduct(market, vendor1, { name: "Product 1" });
    await addSampleProduct(market, vendor1, { name: "Product 2" });
    expect(await market.productsCount()).to.equal(2);
  });

  it("should store product data correctly", async function () {
    const price = ethers.parseUnits("2.5", 18);
    const uri = "ipfs://QmTestImageCID";
    await market.connect(vendor1).addProduct("Soap", price, "Organic soap", uri);
    const product = parseProductTuple(await market.getProduct(0));
    expect(product.name).to.equal("Soap");
    expect(product.priceWei).to.equal(price);
    expect(product.vendor).to.equal(vendor1.address);
    expect(product.imageURI).to.equal(uri);
    expect(product.active).to.be.true;
    expect(product.sold).to.be.false;
  });

  it("should emit ProductAdded event", async function () {
    const price = ethers.parseUnits("1.0", 18);
    const uri = "https://cdn.example.com/p.png";
    await expect(market.connect(vendor1).addProduct("Test", price, "Desc", uri))
      .to.emit(market, "ProductAdded")
      .withArgs(0, vendor1.address, "Test", price, uri);
  });

  it("should revert when name is empty", async function () {
    const price = ethers.parseUnits("1.0", 18);
    await expect(
      market.connect(vendor1).addProduct("", price, "Desc", "ipfs://x")
    ).to.be.revertedWithCustomError(market, "NameRequired");
  });

  it("should revert when name exceeds max length", async function () {
    const price = ethers.parseUnits("1.0", 18);
    const longName = "A".repeat(65);
    await expect(
      market.connect(vendor1).addProduct(longName, price, "Desc", "ipfs://x")
    ).to.be.revertedWithCustomError(market, "NameTooLong");
  });

  it("should revert when description exceeds max length", async function () {
    const price = ethers.parseUnits("1.0", 18);
    const longDesc = "D".repeat(513);
    await expect(
      market.connect(vendor1).addProduct("OK", price, longDesc, "ipfs://x")
    ).to.be.revertedWithCustomError(market, "DescriptionTooLong");
  });

  it("should revert when price is zero", async function () {
    await expect(
      market.connect(vendor1).addProduct("Test", 0, "Desc", "ipfs://x")
    ).to.be.revertedWithCustomError(market, "InvalidPrice");
  });

  it("should revert when image URI is empty", async function () {
    const price = ethers.parseUnits("1.0", 18);
    await expect(
      market.connect(vendor1).addProduct("Test", price, "Desc", "")
    ).to.be.revertedWithCustomError(market, "ImageURIRequired");
  });

  it("should revert when image URI is too long", async function () {
    const price = ethers.parseUnits("1.0", 18);
    const longUri = "https://x/" + "a".repeat(520);
    await expect(
      market.connect(vendor1).addProduct("Test", price, "Desc", longUri)
    ).to.be.revertedWithCustomError(market, "ImageURITooLong");
  });

  it("should mint NFT to the vendor", async function () {
    await addSampleProduct(market, vendor1);
    expect(await market.ownerOf(0)).to.equal(vendor1.address);
  });

  it("should set tokenURI with base64 metadata", async function () {
    await addSampleProduct(market, vendor1);
    const uri = await market.tokenURI(0);
    expect(uri).to.contain("data:application/json;base64,");
  });

  it("should store createdAt timestamp", async function () {
    await addSampleProduct(market, vendor1);
    const view = await market.getProductView(0);
    expect(view.createdAt).to.be.gt(0);
  });
});
