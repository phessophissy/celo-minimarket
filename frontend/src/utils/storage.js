/**
 * Production browser storage helpers for Celo MiniMarket.
 *
 * - Versioned keys (safe migrations)
 * - Quota / private-mode resilience
 * - Optional TTL for cache entries
 * - Namespaced under `cmm:` to avoid collisions
 */

const PREFIX = 'cmm';
const SCHEMA_VERSION = 1;

function fullKey(key) {
  return `${PREFIX}:v${SCHEMA_VERSION}:${key}`;
}

function isBrowser() {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

/**
 * Read a JSON value from localStorage.
 * @template T
 * @param {string} key
 * @param {T} fallback
 * @returns {T}
 */
export function storageGet(key, fallback = null) {
  if (!isBrowser()) return fallback;
  try {
    const raw = window.localStorage.getItem(fullKey(key));
    if (raw == null) return fallback;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && 'exp' in parsed) {
      if (typeof parsed.exp === 'number' && Date.now() > parsed.exp) {
        window.localStorage.removeItem(fullKey(key));
        return fallback;
      }
      return parsed.v !== undefined ? parsed.v : fallback;
    }
    return parsed;
  } catch {
    return fallback;
  }
}

/**
 * Write a JSON value. Silently no-ops on quota errors / private mode.
 * @param {string} key
 * @param {unknown} value
 * @param {{ ttlMs?: number }} [opts]
 * @returns {boolean} whether write succeeded
 */
export function storageSet(key, value, opts = {}) {
  if (!isBrowser()) return false;
  try {
    const payload =
      opts.ttlMs != null
        ? JSON.stringify({ v: value, exp: Date.now() + opts.ttlMs })
        : JSON.stringify(value);
    window.localStorage.setItem(fullKey(key), payload);
    return true;
  } catch {
    return false;
  }
}

/**
 * Remove a namespaced key.
 * @param {string} key
 */
export function storageRemove(key) {
  if (!isBrowser()) return;
  try {
    window.localStorage.removeItem(fullKey(key));
  } catch {
    /* ignore */
  }
}

/**
 * Clear all Celo MiniMarket keys for the current schema version.
 */
export function storageClearNamespace() {
  if (!isBrowser()) return;
  try {
    const needle = `${PREFIX}:v${SCHEMA_VERSION}:`;
    const toRemove = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(needle)) toRemove.push(k);
    }
    toRemove.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    /* ignore */
  }
}

// ── Product list cache (off-chain read cache) ───────────────────────────────

const PRODUCTS_CACHE_KEY = 'products:active';
const DEFAULT_PRODUCT_TTL_MS = 60_000; // 1 minute

/**
 * Normalize a product from contract return (tuple or struct object).
 */
export function normalizeProduct(raw) {
  if (!raw) return null;
  // ethers v5 Result / struct
  const tokenId = raw.tokenId ?? raw[0];
  const vendor = raw.vendor ?? raw[1];
  const name = raw.name ?? raw[2];
  const priceWei = raw.priceWei ?? raw[3];
  const description = raw.description ?? raw[4];
  const imageURI = raw.imageURI ?? raw.imageData ?? raw[5];
  const active = raw.active ?? raw[6];
  const sold = raw.sold ?? raw[7];
  const createdAt = raw.createdAt ?? raw[8] ?? 0;

  return {
    tokenId,
    vendor,
    name: String(name ?? ''),
    priceWei,
    description: String(description ?? ''),
    imageURI: String(imageURI ?? ''),
    // keep imageData alias for existing UI components
    imageData: String(imageURI ?? ''),
    active: Boolean(active),
    sold: Boolean(sold),
    createdAt: Number(createdAt) || 0,
  };
}

/**
 * Cache serialized products (priceWei as string for JSON safety).
 */
export function cacheActiveProducts(products, ttlMs = DEFAULT_PRODUCT_TTL_MS) {
  const serializable = products.map((p) => ({
    tokenId: String(p.tokenId),
    vendor: p.vendor,
    name: p.name,
    priceWei: p.priceWei?.toString?.() ?? String(p.priceWei),
    description: p.description,
    imageURI: p.imageURI || p.imageData || '',
    active: p.active,
    sold: p.sold,
    createdAt: p.createdAt || 0,
  }));
  return storageSet(PRODUCTS_CACHE_KEY, serializable, { ttlMs });
}

/**
 * @returns {Array|null} cached products or null if miss/expired
 */
export function readCachedActiveProducts() {
  const cached = storageGet(PRODUCTS_CACHE_KEY, null);
  if (!Array.isArray(cached)) return null;
  return cached.map((p) => ({
    ...p,
    // leave priceWei as string; App will wrap with ethers BigNumber when needed
    imageData: p.imageURI || p.imageData || '',
  }));
}

export function clearProductCache() {
  storageRemove(PRODUCTS_CACHE_KEY);
}

// ── Form draft (list product) ───────────────────────────────────────────────

const DRAFT_KEY = 'draft:list-product';

export function saveListDraft(draft) {
  // Never persist huge base64 images — only URIs
  const safe = {
    name: (draft.name || '').slice(0, 64),
    price: draft.price || '',
    description: (draft.description || '').slice(0, 512),
    imageUrl: (draft.imageUrl || '').slice(0, 512),
    savedAt: Date.now(),
  };
  if (safe.imageUrl.startsWith('data:')) {
    safe.imageUrl = '';
  }
  return storageSet(DRAFT_KEY, safe, { ttlMs: 7 * 24 * 60 * 60 * 1000 });
}

export function loadListDraft() {
  return storageGet(DRAFT_KEY, null);
}

export function clearListDraft() {
  storageRemove(DRAFT_KEY);
}

// ── Image URI validation (client-side guard matching contract caps) ─────────

export const STORAGE_LIMITS = {
  MAX_NAME_LENGTH: 64,
  MAX_DESCRIPTION_LENGTH: 512,
  MAX_IMAGE_URI_LENGTH: 512,
  MAX_PAGE_SIZE: 50,
};

/**
 * Validate listing fields before sending a tx (mirrors contract caps).
 * @returns {{ ok: true } | { ok: false, error: string }}
 */
export function validateListingInput({ name, price, description, imageUrl }) {
  const n = (name || '').trim();
  if (!n) return { ok: false, error: 'Name required' };
  if (n.length > STORAGE_LIMITS.MAX_NAME_LENGTH) {
    return { ok: false, error: `Name max ${STORAGE_LIMITS.MAX_NAME_LENGTH} characters` };
  }
  if ((description || '').length > STORAGE_LIMITS.MAX_DESCRIPTION_LENGTH) {
    return { ok: false, error: `Description max ${STORAGE_LIMITS.MAX_DESCRIPTION_LENGTH} characters` };
  }
  const uri = (imageUrl || '').trim();
  if (!uri) return { ok: false, error: 'Image URI required' };
  if (uri.length > STORAGE_LIMITS.MAX_IMAGE_URI_LENGTH) {
    return { ok: false, error: `Image URI max ${STORAGE_LIMITS.MAX_IMAGE_URI_LENGTH} characters` };
  }
  if (uri.startsWith('data:')) {
    return {
      ok: false,
      error: 'Do not store base64 images on-chain. Use IPFS or HTTPS URL.',
    };
  }
  // Allow ipfs://, https://, http:// (http for local/dev)
  if (!/^(ipfs:\/\/|https:\/\/|http:\/\/)/i.test(uri)) {
    return { ok: false, error: 'Image must be ipfs:// or https:// URL' };
  }
  const priceNum = Number(price);
  if (!price || Number.isNaN(priceNum) || priceNum <= 0) {
    return { ok: false, error: 'Price must be greater than 0' };
  }
  return { ok: true };
}

/**
 * Resolve image URI for display (ipfs → gateway).
 */
export function resolveImageUrl(uri, gateway = 'https://ipfs.io/ipfs/') {
  if (!uri) return '';
  if (uri.startsWith('ipfs://')) {
    return gateway + uri.slice(7).replace(/^ipfs\//, '');
  }
  return uri;
}
