import { useCallback, useEffect, useState } from 'react';

// Runs a read function, reloads on request and refreshes on a timer.
// The loader is called only from effects. Pass { pollMs: 0 } to turn off polling.
export function useAsyncData(loader, deps = [], { pollMs = 5000 } = {}) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((value) => value + 1), []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    Promise.resolve()
      .then(loader)
      .then((result) => {
        if (active) setData(result);
      })
      .catch((err) => {
        if (active) setError(err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  useEffect(() => {
    if (!Number.isFinite(pollMs) || pollMs < 1000) return undefined;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setTick((value) => value + 1);
    }, pollMs);
    return () => clearInterval(timer);
  }, [pollMs]);

  return { data, error, loading, reload, setData };
}
