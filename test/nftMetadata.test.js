import { expect } from "chai";
import hre from "hardhat";
import { deployMarket, fundAndApprove } from "./helpers.js";
const { ethers } = hre;

describe("CeloMiniMarket - NFT Metadata", function () {
  let market, cusd, vendor, buyer;

  beforeEach(async function () {
    [, vendor, buyer] = await ethers.getSigners();
    ({ market, cusd } = await deployMarket());
  });

  it("should generate valid base64 tokenURI", async function () {
    const price = ethers.parseUnits("5.0", 18);
    await market
      .connect(vendor)
      .addProduct("Art", price, "Digital art", "https://img.example.com/art.png");
    const uri = await market.tokenURI(0);
    expect(uri).to.match(/^data:application\/json;base64,/);
  });

  it("should have unique tokenURI per product", async function () {
    const price = ethers.parseUnits("1.0", 18);
    await market.connect(vendor).addProduct("P1", price, "D1", "ipfs://img1");
    await market.connect(vendor).addProduct("P2", price, "D2", "ipfs://img2");
    const uri1 = await market.tokenURI(0);
    const uri2 = await market.tokenURI(1);
    expect(uri1).to.not.equal(uri2);
  });

  it("should revert tokenURI for burned token", async function () {
    const price = ethers.parseUnits("1.0", 18);
    await market.connect(vendor).addProduct("Burn", price, "desc", "ipfs://img");
    await fundAndApprove(cusd, buyer, market, price);
    await market.connect(buyer).purchaseProduct(0);
    await expect(market.tokenURI(0)).to.be.reverted;
  });
});
