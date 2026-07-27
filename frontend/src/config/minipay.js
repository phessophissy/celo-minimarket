// MiniPay wallet configuration
// MiniPay is a stablecoin wallet by Opera, built on Celo
// Docs: https://docs.celo.org/build-on-celo/build-on-minipay/overview

export const MINIPAY_CONFIG = {
  // Supported stablecoins in MiniPay (cUSD / USDm is primary for this market)
  supportedTokens: {
    cUSD: '0x765DE816845861e75A25fCA122bb6898B8B1282a',
    USDC: '0xcebA9300f2b948710d2653dD7B07f33A8B32118C',
    USDT: '0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e',
  },
  chainId: 42220,
  testnetChainId: 44787,
  rpcUrl: 'https://forno.celo.org',
  testnetRpcUrl: 'https://alfajores-forno.celo-testnet.org',
};

/**
 * True when running inside MiniPay's in-app browser.
 * MiniPay injects window.ethereum with isMiniPay === true.
 */
export function detectMiniPay() {
  return !!(
    typeof window !== 'undefined' &&
    window.ethereum &&
    window.ethereum.isMiniPay
  );
}

/**
 * MiniPay (or other) injected ethereum provider.
 */
export function getMiniPayProvider() {
  if (typeof window === 'undefined') return null;
  if (window.ethereum?.isMiniPay) return window.ethereum;
  return null;
}

/**
 * Any injected provider (MiniPay preferred).
 */
export function getInjectedProvider() {
  if (typeof window === 'undefined') return null;
  return window.ethereum || null;
}

/**
 * Request accounts per MiniPay docs (eth_requestAccounts).
 * @returns {Promise<string|null>} checksum-ready address or null
 */
export async function connectMiniPay() {
  const provider = getInjectedProvider();
  if (!provider) return null;
  try {
    const accounts = await provider.request({
      method: 'eth_requestAccounts',
      params: [],
    });
    return accounts?.[0] || null;
  } catch (err) {
    console.warn('[MiniPay] eth_requestAccounts failed:', err);
    return null;
  }
}

/**
 * Silent account read (no prompt if already authorized).
 */
export async function getMiniPayAccounts() {
  const provider = getInjectedProvider();
  if (!provider) return [];
  try {
    const accounts = await provider.request({ method: 'eth_accounts', params: [] });
    return Array.isArray(accounts) ? accounts : [];
  } catch {
    return [];
  }
}

/**
 * Ensure wallet is on Celo mainnet (42220). Best-effort switch.
 */
export async function ensureCeloMainnet() {
  const provider = getInjectedProvider();
  if (!provider) return false;
  try {
    const chainIdHex = await provider.request({ method: 'eth_chainId' });
    const chainId = typeof chainIdHex === 'string' ? parseInt(chainIdHex, 16) : Number(chainIdHex);
    if (chainId === MINIPAY_CONFIG.chainId) return true;

    await provider.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: '0xa4ec' }], // 42220
    });
    return true;
  } catch (err) {
    // MiniPay is always on Celo — switch may be unsupported; continue
    console.warn('[MiniPay] chain switch skipped:', err?.message || err);
    return detectMiniPay();
  }
}

/**
 * Build ethers-compatible overrides for MiniPay:
 * - legacy (type 0) only — no EIP-1559 fields
 * - optional feeCurrency (cUSD gas on Celo)
 *
 * @param {Record<string, unknown>} [overrides]
 * @param {{ feeInCusd?: boolean }} [opts]
 */
export function miniPayTxOverrides(overrides = {}, opts = {}) {
  const tx = { ...overrides };
  delete tx.maxFeePerGas;
  delete tx.maxPriorityFeePerGas;
  delete tx.maxFeePerBlobGas;
  // Prefer legacy type when in MiniPay
  if (detectMiniPay()) {
    tx.type = 0;
    if (opts.feeInCusd) {
      // Celo fee currency: pay gas in cUSD (supported by MiniPay)
      tx.feeCurrency = MINIPAY_CONFIG.supportedTokens.cUSD;
    }
  }
  return tx;
}

/**
 * True on narrow viewports (phone / MiniPay webview).
 */
export function isMobileViewport() {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(max-width: 768px)').matches;
}
