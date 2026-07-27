import { createAppKit } from '@reown/appkit/react'
import { Ethers5Adapter } from '@reown/appkit-adapter-ethers5'
import { celo, celoAlfajores } from '@reown/appkit/networks'
import { detectMiniPay } from './minipay'

// Get your projectId from https://cloud.reown.com
const projectId = import.meta.env.VITE_REOWN_PROJECT_ID || '7f100a30681d28871c0aaa5d1f6d1121'

const isMiniPay = typeof window !== 'undefined' && detectMiniPay()

const metadata = {
  name: 'Celo MiniMarket',
  description: 'Decentralized marketplace on Celo — MiniPay compatible, cUSD payments',
  url: typeof window !== 'undefined' ? window.location.origin : 'https://celo-minimarket.vercel.app',
  icons: ['https://celo-minimarket.vercel.app/logo.svg'],
}

const networks = [celo, celoAlfajores]
const ethers5Adapter = new Ethers5Adapter()

/**
 * AppKit config:
 * - MiniPay: prefer injected wallet, hide email/social noise
 * - Default network Celo mainnet (required for MiniPay)
 */
export const appKit = createAppKit({
  adapters: [ethers5Adapter],
  networks,
  metadata,
  projectId,
  features: {
    analytics: !isMiniPay, // lighter in MiniPay webview
    email: false,
    socials: [],
    // Injected wallets (MiniPay, MetaMask, etc.)
    emailShowWallets: false,
  },
  // Always surface injected first for mobile / MiniPay
  enableInjected: true,
  enableWalletConnect: !isMiniPay,
  enableCoinbase: false,
  allWallets: isMiniPay ? 'HIDE' : 'SHOW',
  defaultNetwork: celo,
  themeMode: 'light',
  themeVariables: {
    '--w3m-accent': '#FBCC5C',
    '--w3m-border-radius-master': '2px',
  },
})

export { projectId, metadata }
export { MARKETPLACE_CONFIG } from './marketplace.js'
