import '@nomicfoundation/hardhat-toolbox';
import '@nomicfoundation/hardhat-verify';
import 'dotenv/config';

function accountsFromEnv() {
  const raw = process.env.PRIVATE_KEY?.trim();
  if (!raw) return [];
  const key = raw.startsWith('0x') ? raw : `0x${raw}`;
  return [key];
}

/** @type import('hardhat/config').HardhatUserConfig */
export default {
  solidity: {
    version: '0.8.20',
    settings: {
      evmVersion: 'paris',
      optimizer: {
        enabled: true,
        runs: 200,
      },
      viaIR: false,
    },
  },
  // Source of truth only — ignore flattened verification dumps
  paths: {
    sources: './contracts',
  },
  // Exclude flattened / verification copies that redefine CeloMiniMarket
  mocha: {
    timeout: 120000,
  },
  networks: {
    hardhat: {
      chainId: 31337,
    },
    celo: {
      url: process.env.CELO_MAINNET_RPC || 'https://forno.celo.org',
      accounts: accountsFromEnv(),
      chainId: 42220,
    },
    alfajores: {
      url: process.env.CELO_ALFAJORES_RPC || 'https://alfajores-forno.celo-testnet.org',
      accounts: accountsFromEnv(),
      chainId: 44787,
    },
  },
  // Celoscan via Etherscan API V2 (needs a real ETHERSCAN_API_KEY from etherscan.io)
  etherscan: {
    enabled: Boolean(
      process.env.ETHERSCAN_API_KEY || process.env.CELOSCAN_API_KEY
    ),
    apiKey: process.env.ETHERSCAN_API_KEY || process.env.CELOSCAN_API_KEY || '',
    customChains: [
      {
        network: 'celo',
        chainId: 42220,
        urls: {
          apiURL: 'https://api.etherscan.io/v2/api',
          browserURL: 'https://celoscan.io',
        },
      },
    ],
  },
  // Free verification (no API key)
  sourcify: {
    enabled: true,
  },
  blockscout: {
    enabled: true,
    customChains: [
      {
        network: 'celo',
        chainId: 42220,
        urls: {
          apiURL: 'https://celo.blockscout.com/api',
          browserURL: 'https://celo.blockscout.com',
        },
      },
    ],
  },
};
