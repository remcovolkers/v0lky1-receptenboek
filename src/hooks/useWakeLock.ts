import { useCallback, useEffect, useRef, useState } from 'react';

export interface UseWakeLockResult {
  isSupported: boolean;
  isActive: boolean;
  statusMessage: string | null;
  toggle: () => Promise<void>;
}

export function useWakeLock(): UseWakeLockResult {
  const isSupported =
    typeof navigator !== 'undefined' &&
    'wakeLock' in navigator &&
    typeof navigator.wakeLock?.request === 'function';

  const [isActive, setIsActive] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const sentinelRef = useRef<WakeLockSentinel | null>(null);
  const wantedRef = useRef(false);

  const releaseLock = useCallback(async () => {
    wantedRef.current = false;
    if (sentinelRef.current) {
      try {
        await sentinelRef.current.release();
      } catch {
        // Al vrijgegeven
      }
      sentinelRef.current = null;
    }
    setIsActive(false);
  }, []);

  const requestLock = useCallback(async (): Promise<boolean> => {
    if (!isSupported) {
      setStatusMessage(
        'Je browser ondersteunt automatisch wakker houden niet; pas eventueel de schermtijd van je toestel aan.'
      );
      return false;
    }

    try {
      const sentinel = await navigator.wakeLock.request('screen');
      sentinelRef.current = sentinel;
      wantedRef.current = true;
      setIsActive(true);
      setStatusMessage('Scherm blijft aan tijdens het koken.');

      const handleRelease = () => {
        if (!wantedRef.current) {
          setIsActive(false);
        }
      };

      sentinel.addEventListener('release', handleRelease);
      return true;
    } catch {
      wantedRef.current = false;
      setIsActive(false);
      setStatusMessage(
        'Kon scherm niet wakker houden (bijv. spaarstand of browservoorwaarde).'
      );
      return false;
    }
  }, [isSupported]);

  const toggle = useCallback(async () => {
    if (isActive) {
      await releaseLock();
      setStatusMessage('Scherm aanhouden uitgeschakeld.');
    } else {
      await requestLock();
    }
  }, [isActive, releaseLock, requestLock]);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && wantedRef.current) {
        void requestLock();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (sentinelRef.current) {
        void sentinelRef.current.release().catch(() => {});
        sentinelRef.current = null;
      }
    };
  }, [requestLock]);

  return {
    isSupported,
    isActive,
    statusMessage,
    toggle,
  };
}
