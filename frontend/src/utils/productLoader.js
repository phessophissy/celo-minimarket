/**
 * Production product loader: paginated contract reads + local cache.
 */
import { ethers } from 'ethers';
import {
  STORAGE_LIMITS,
  normalizeProduct,
  cacheActiveProducts,
  readCachedActiveProducts,
  clearProductCache,
} from './storage';

const ERC20_ABI = [
  'function allowance(address owner, address spender) view returns (uint256)',
  'function approve(address spender, uint256 amount) returns (bool)',
  'function balanceOf(address account) view returns (uint256)',
  'function decimals() view returns (uint8)',
];

/**
 * Load all active products via pagination (bounded pages).
 * Falls back to zero-arg getActiveProducts() if paginated overload is unavailable.
 *
 * @param {ethers.Contract} market
 * @param {{ useCache?: boolean, maxPages?: number }} [opts]
 */
export async function loadAllActiveProducts(market, opts = {}) {
  const { useCache = true, maxPages = 40 } = opts;

  if (useCache) {
    const cached = readCachedActiveProducts();
    if (cached?.length) {
      // Return cache immediately; caller may still refresh in background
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

/**
 * Force refresh from chain and update cache.
 */
export async function refreshActiveProducts(market, maxPages = 40) {
  clearProductCache();
  const products = await fetchActiveProductsFromChain(market, maxPages);
  cacheActiveProducts(products);
  return products;
}

async function fetchActiveProductsFromChain(market, maxPages) {
  const pageSize = STORAGE_LIMITS.MAX_PAGE_SIZE;
  const collected = [];

  // Prefer activeProductsCount + paginated overload when available
  let total = null;
  try {
    total = Number(await market.activeProductsCount());
  } catch {
    total = null;
  }

  if (total === 0) return [];

  // Try paginated path
  let supportsPagination = true;
  try {
    // Probe overload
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
 * Ensure buyer has approved the market for `amount` cUSD, then purchase.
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

  const allowance = await cusd.allowance(owner, marketAddress);
  if (allowance.lt(priceWei)) {
    const approveTx = await cusd.approve(marketAddress, priceWei);
    await approveTx.wait();
  }

  const tx = await market.purchaseProduct(tokenId);
  return tx.wait();
}

export { ERC20_ABI };
