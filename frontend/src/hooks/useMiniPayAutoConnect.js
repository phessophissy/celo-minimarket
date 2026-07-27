import { useState, useEffect } from 'react';
import { detectMiniPay, connectMiniPay } from '../config/minipay';

/**
 * Auto-connect when running inside MiniPay using eth_requestAccounts
 * (official MiniPay flow — not a wallet modal).
 *
 * @param {{ isConnected?: boolean, onConnected?: (address: string) => void }} opts
 */
export default function useMiniPayAutoConnect({ isConnected, onConnected } = {}) {
  const [autoConnected, setAutoConnected] = useState(false);

  useEffect(() => {
    if (isConnected || autoConnected) return;
    if (!detectMiniPay()) return;

    let cancelled = false;

    const tryAutoConnect = async () => {
      try {
        const addr = await connectMiniPay();
        if (!cancelled && addr) {
          setAutoConnected(true);
          onConnected?.(addr);
          console.log('[MiniPay] Auto-connected', addr.slice(0, 8) + '…');
        }
      } catch (err) {
        console.warn('[MiniPay] Auto-connect failed:', err);
      }
    };

    const timer = setTimeout(tryAutoConnect, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isConnected, autoConnected, onConnected]);

  return { autoConnected };
}
