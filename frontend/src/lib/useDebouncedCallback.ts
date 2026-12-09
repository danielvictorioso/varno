import { useCallback, useEffect, useRef } from "react";

/** Returns a stable function that runs `fn` after `ms` of quiet; `flush` runs it now, `cancel` drops it. */
export function useDebouncedCallback<A extends unknown[]>(fn: (...args: A) => void, ms: number) {
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef(fn);
  useEffect(() => {
    latest.current = fn;
  });
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const cancel = useCallback(() => window.clearTimeout(timer.current), []);
  const call = useCallback(
    (...args: A) => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => latest.current(...args), ms);
    },
    [ms],
  );
  const flush = useCallback((...args: A) => {
    window.clearTimeout(timer.current);
    latest.current(...args);
  }, []);
  return { call, flush, cancel };
}
