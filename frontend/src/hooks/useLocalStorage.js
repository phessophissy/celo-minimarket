import { useState, useEffect, useCallback } from 'react';
import { storageGet, storageSet, storageRemove } from '../utils/storage';

/**
 * Production useLocalStorage: versioned keys, TTL support, cross-tab sync.
 *
 * @param {string} key logical key (namespaced automatically)
 * @param {any} initialValue
 * @param {{ ttlMs?: number }} [options]
 */
export default function useLocalStorage(key, initialValue, options = {}) {
  const [value, setValue] = useState(() => {
    const stored = storageGet(key, undefined);
    return stored !== undefined && stored !== null ? stored : initialValue;
  });

  useEffect(() => {
    storageSet(key, value, options.ttlMs != null ? { ttlMs: options.ttlMs } : {});
  }, [key, value, options.ttlMs]);

  // Cross-tab sync
  useEffect(() => {
    const onStorage = (e) => {
      if (!e.key || !e.key.includes(key)) return;
      const next = storageGet(key, initialValue);
      setValue(next);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [key, initialValue]);

  const remove = useCallback(() => {
    storageRemove(key);
    setValue(initialValue);
  }, [key, initialValue]);

  return [value, setValue, remove];
}
