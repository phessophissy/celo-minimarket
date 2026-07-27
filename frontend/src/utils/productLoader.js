/**
 * Production product loader: paginated contract reads + local cache.
 * MiniPay-safe: legacy (type 0) txs, no EIP-1559 fields.
 */
import { ethers } from 'ethers';
import {
  STORAGE_LIMITS,
  normalizeProduct,
  cacheActiveProducts,
  readCachedActiveProducts,
  clearProductCache,
} from './storage';
import { detectMiniPay, miniPayTxOverrides } from '../config/minipay';

const ERC20_ABI = [
  'function allowance(address owner, address spender) view returns (uint256)',
  'function approve(address spender, uint256 amount) returns (bool)',
  'function balanceOf(address account) view returns (uint256)',
  'function decimals() view returns (uint8)',
];

/**
 * Load all active products via pagination (bounded pages).
 */
export async function loadAllActiveProducts(market, opts = {}) {
  const { useCache = true, maxPages = 40 } = opts;

  if (useCache) {
    const cached = readCachedActiveProducts();
    if (cached?.length) {
      return {
        products: rehydrateProducts(cached),
        fromCache: true,
      };
    }
  }

  const products = await fetchActiveProductsFromChain(market, maxPages);
  cacheActiveProducts(products);
  return { products, fromCache: false };
}

export async function refreshActiveProducts(market, maxPages = 40) {
  clearProductCache();
  const products = await fetchActiveProductsFromChain(market, maxPages);
  cacheActiveProducts(products);
  return products;
}

async function fetchActiveProductsFromChain(market, maxPages) {
  const pageSize = STORAGE_LIMITS.MAX_PAGE_SIZE;
  const collected = [];

  let total = null;
  try {
    total = Number(await market.activeProductsCount());
  } catch {
    total = null;
  }

  if (total === 0) return [];

  let supportsPagination = true;
  try {
    await market['getActiveProducts(uint256,uint256)'](0, 1);
  } catch {
    supportsPagination = false;
  }

  if (!supportsPagination) {
    const list = await market['getActiveProducts()']().catch(() => market.getActiveProducts());
    return (Array.isArray(list) ? list : []).map(normalizeProduct).filter(Boolean);
  }

  let offset = 0;
  let pages = 0;
  const hardStop = total != null ? total : pageSize * maxPages;

  while (offset < hardStop && pages < maxPages) {
    const page = await market['getActiveProducts(uint256,uint256)'](offset, pageSize);
    const rows = (Array.isArray(page) ? page : []).map(normalizeProduct).filter(Boolean);
    if (rows.length === 0) break;
    collected.push(...rows);
    offset += rows.length;
    pages += 1;
    if (rows.length < pageSize) break;
    if (total != null && offset >= total) break;
  }

  return collected;
}

function rehydrateProducts(cached) {
  return cached.map((p) => ({
    ...normalizeProduct(p),
    priceWei: ethers.BigNumber.from(p.priceWei),
  }));
}

/**
 * Resolve gas overrides for MiniPay (legacy + optional gasPrice).
 */
async function resolveTxOverrides(signer) {
  if (!detectMiniPay()) return {};
  try {
    const provider = signer.provider;
    const gasPrice = await provider.getGasPrice();
    return miniPayTxOverrides({ gasPrice });
  } catch {
    return miniPayTxOverrides({});
  }
}

/**
 * Ensure buyer has approved the market for `amount` cUSD, then purchase.
 * Uses MiniPay-compatible legacy transactions when inside MiniPay.
 */
export async function purchaseWithCusd({
  signer,
  marketAddress,
  marketAbi,
  cusdAddress,
  tokenId,
  priceWei,
}) {
  const cusd = new ethers.Contract(cusdAddress, ERC20_ABI, signer);
  const market = new ethers.Contract(marketAddress, marketAbi, signer);
  const owner = await signer.getAddress();
  const overrides = await resolveTxOverrides(signer);

  const allowance = await cusd.allowance(owner, marketAddress);
  if (allowance.lt(priceWei)) {
    const approveTx = await cusd.approve(marketAddress, priceWei, overrides);
    await approveTx.wait();
  }

  const tx = await market.purchaseProduct(tokenId, overrides);
  return tx.wait();
}

/**
 * List a product with MiniPay-safe tx overrides.
 */
export async function addProductTx(market, { name, priceWei, description, imageURI }, signer) {
  const overrides = await resolveTxOverrides(signer);
  const tx = await market.addProduct(name, priceWei, description, imageURI, overrides);
  return tx.wait();
}

export { ERC20_ABI };
