export const MARKET_ADDRESS =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_MARKET_ADDRESS) ||
  '0xbaBB78a2110326f45A610608c8b18f24b074244E';
export const CUSD_ADDRESS =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_CUSD_ADDRESS) ||
  '0x765DE816845861e75A25fCA122bb6898B8B1282a';
export const CELO_RPC_URL =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_CELO_RPC_URL) ||
  'https://forno.celo.org';
export const CELO_EXPLORER = 'https://celoscan.io';
export const CELO_CHAIN_ID = 42220;

/** Mirrors on-chain production caps */
export const STORAGE_LIMITS = {
  MAX_NAME_LENGTH: 64,
  MAX_DESCRIPTION_LENGTH: 512,
  MAX_IMAGE_URI_LENGTH: 512,
  MAX_PAGE_SIZE: 50,
};

export const CELO_COLORS = {
  green: '#35D07F',
  gold: '#FBCC5C',
  dark: '#2E3338',
  violet: '#BF97FF',
  red: '#FB7C6D',
  blue: '#3488EC',
};
