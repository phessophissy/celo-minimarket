import { useState, useEffect, useCallback } from 'react';
import {
  detectMiniPay,
  connectMiniPay as connectMiniPayWallet,
  getMiniPayAccounts,
  ensureCeloMainnet,
} from '../config/minipay';

/**
 * Hook to detect and interact with MiniPay wallet.
 * MiniPay injects window.ethereum with isMiniPay flag.
 */
export default function useMiniPay() {
  const [isMiniPay, setIsMiniPay] = useState(() => detectMiniPay());
  const [miniPayAddress, setMiniPayAddress] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    const detect = async () => {
      try {
        const mini = detectMiniPay();
        setIsMiniPay(mini);
        if (!mini) return;

        const accounts = await getMiniPayAccounts();
        if (!cancelled && accounts[0]) {
          setMiniPayAddress(accounts[0]);
        }
      } catch (err) {
        console.warn('MiniPay detection error:', err);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    detect();
    return () => { cancelled = true; };
  }, []);

  const connectMiniPay = useCallback(async () => {
    if (!detectMiniPay()) return null;
    try {
      await ensureCeloMainnet();
      const addr = await connectMiniPayWallet();
      if (addr) setMiniPayAddress(addr);
      return addr;
    } catch (err) {
      console.error('MiniPay connect error:', err);
      return null;
    }
  }, []);

  return { isMiniPay, miniPayAddress, isLoading, connectMiniPay };
}
