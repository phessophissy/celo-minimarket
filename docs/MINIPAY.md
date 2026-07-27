# MiniPay compatibility

Celo MiniMarket is built to run as a Mini App inside [MiniPay](https://docs.celo.org/build-on-celo/build-on-minipay/overview).

## Checklist

| Requirement | Status |
|-------------|--------|
| Detect `window.ethereum.isMiniPay` | ✅ `config/minipay.js` |
| Connect via `eth_requestAccounts` (no modal required) | ✅ App auto-connect |
| Celo mainnet (42220) | ✅ default network + ensure switch |
| cUSD / stablecoin payments | ✅ ERC-20 approve + purchase |
| Legacy txs (no EIP-1559) | ✅ `miniPayTxOverrides` / `productLoader` |
| Mobile viewport + safe areas | ✅ `index.html`, `layout.css`, `minipay.css` |
| Touch targets ≥ 44px | ✅ MiniPay + mobile CSS |
| Inputs ≥ 16px (no iOS zoom) | ✅ forms + minipay CSS |
| Lightweight UI in MiniPay | ✅ particles off, denser layout |

## User flow inside MiniPay

1. User opens `https://celo-minimarket.vercel.app` from MiniPay discovery / browser.
2. App detects MiniPay and calls `eth_requestAccounts`.
3. Header shows **MiniPay 0x…** badge (no Connect Wallet modal).
4. List / buy use injected provider; txs are **type 0** with `gasPrice`.
5. Purchase path: approve cUSD → `purchaseProduct`.

## Dev testing

- Chrome cannot fully emulate MiniPay. Use the MiniPay app “open URL” / dApp browser.
- On desktop, normal AppKit connect still works (Valora, MetaMask, WalletConnect).

## Key files

- `frontend/src/config/minipay.js` — detection, connect, tx overrides
- `frontend/src/config/appkit.js` — injected-first wallet modal for non-MiniPay
- `frontend/src/utils/productLoader.js` — MiniPay-safe approve + buy
- `frontend/src/App.jsx` — auto-connect + mobile layout classes
- `frontend/src/styles/minipay.css` — MiniPay / phone UX
