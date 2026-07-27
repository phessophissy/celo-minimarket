import { detectMiniPay, miniPayTxOverrides } from '../config/minipay';

/**
 * Build a transaction compatible with MiniPay.
 * MiniPay only supports legacy transactions (not EIP-1559).
 */
export function buildMiniPayTransaction(txParams) {
  if (!detectMiniPay()) return txParams;
  return miniPayTxOverrides(txParams);
}

/**
 * Check if the current network is Celo mainnet or testnet
 */
export async function verifyCeloNetwork(provider) {
  try {
    const network = await provider.getNetwork();
    // ethers v5 chainId may be BigNumber
    const chainId = Number(network.chainId);
    const isCelo = chainId === 42220 || chainId === 44787;
    return {
      isCelo,
      chainId,
      isMainnet: chainId === 42220,
      isTestnet: chainId === 44787,
    };
  } catch {
    return { isCelo: false, chainId: 0, isMainnet: false, isTestnet: false };
  }
}

export { miniPayTxOverrides };
