// Core client
export { CeloMiniMarket } from "./client";

// ABI
export { CELO_MINIMARKET_ABI, ERC20_ABI } from "./abi";

// Constants
export {
  CONTRACTS,
  CHAIN_IDS,
  RPC_URLS,
  SUPPORTED_STABLECOINS,
} from "./constants";

// MiniPay utilities
export {
  detectMiniPay,
  getMiniPayProvider,
  requestMiniPayAccounts,
  getMiniPayAddress,
  buildMiniPayTransaction,
  verifyCeloNetwork,
} from "./minipay";

// Token utilities
export {
  getStablecoinBalances,
  formatStablecoin,
  parseStablecoin,
} from "./tokens";

// Types
export type {
  Product,
  StablecoinBalance,
  StablecoinBalances,
  NetworkInfo,
  MiniPayInfo,
  MiniMarketConfig,
  AddProductParams,
  TransactionResult,
} from "./types";
export type { StablecoinSymbol, ChainId } from "./constants";

// Validation utilities
export {
  isValidAddress,
  isValidPrice,
  isValidProductName,
  isValidDescription,
  isValidTokenId,
  validateAddProductParams,
} from "./validation";

// SDK version metadata
export { SDK_VERSION, MIN_ETHERS_VERSION, printSDKInfo } from "./version";

// Gas estimation utilities
export { estimateGas, addGasBuffer } from "./gas";
export type { GasEstimate } from "./gas";

// Token approval utilities
export { getAllowance, approveToken, ensureAllowance } from "./approval";
