import { useCallback, useEffect, useRef, useState } from 'react';
import { HttpError } from './api-client';
/** Polling, visibility refresh and manual retry share one request gate. */
export function useQueueResource<T>(load: () => Promise<T>, poll = false) {
  const [data, setData] = useState<T>();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const refreshRef = useRef<(background?: boolean, discard?: boolean) => Promise<void>>(async () => {});
  useEffect(() => {
    let active = true;
    let pending = false;
    let retryQueued = false;
    let hasSnapshot = false;
    let timer: number | undefined;
    async function refresh(background = false, discard = false) {
      if (!active) return;
      if (discard) {
        hasSnapshot = false;
        setData(undefined);
        setLoading(true);
      }
      if (pending) {
        if (!background) retryQueued = true;
        return;
      }
      pending = true;
      setRefreshing(true);
      if (!hasSnapshot) setLoading(true);
      try {
        const value = await load();
        if (active && !retryQueued) { hasSnapshot = true; setData(value); setError(null); }
      } catch (failure) {
        if (active && failure instanceof HttpError && (failure.status === 401 || failure.status === 403)) {
          hasSnapshot = false;
          setData(undefined);
          setError(failure);
          if (failure.status === 401) {
            retryQueued = false;
            active = false;
            stopTimer();
            document.removeEventListener('visibilitychange', visibilityChanged);
            setLoading(false);
            setRefreshing(false);
          }
        } else if (active && !retryQueued) setError(failure);
      } finally {
        pending = false;
        if (active && retryQueued) {
          retryQueued = false;
          void refresh();
        } else if (active) { setLoading(false); setRefreshing(false); }
      }
    }
    refreshRef.current = refresh;
    const stopTimer = () => {
      if (timer !== undefined) window.clearInterval(timer);
      timer = undefined;
    };
    const startTimer = () => {
      stopTimer();
      if (poll && document.visibilityState === 'visible') {
        timer = window.setInterval(() => {
          if (document.visibilityState === 'visible') void refresh(true);
        }, 10000);
      }
    };
    const visibilityChanged = () => {
      stopTimer();
      if (document.visibilityState === 'visible') { void refresh(true); startTimer(); }
    };
    // StrictMode can clean up this effect before the first request needs to start.
    queueMicrotask(() => { void refresh(); });
    startTimer();
    if (poll) document.addEventListener('visibilitychange', visibilityChanged);
    return () => {
      active = false;
      stopTimer();
      document.removeEventListener('visibilitychange', visibilityChanged);
    };
  }, [load, poll]);
  const retry = useCallback(() => { void refreshRef.current(); }, []);
  const refreshScope = useCallback(() => { void refreshRef.current(false, true); }, []);
  return { data, loading, refreshing, error, retry, refreshScope };
}
