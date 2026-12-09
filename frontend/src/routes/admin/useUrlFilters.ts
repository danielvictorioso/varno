import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";

/** Query text kept in the URL (replace, never push); a draft mirror keeps the input responsive while typing. */
export function useUrlSearch(delay = 400, param = "q") {
  const [params, setParams] = useSearchParams();
  const urlValue = params.get(param) ?? "";
  const [draft, setDraft] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const commit = useCallback(
    (value: string) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (value.trim()) next.set(param, value);
          else next.delete(param);
          return next;
        },
        { replace: true },
      );
      setDraft(null);
    },
    [setParams, param],
  );

  const onChange = useCallback(
    (value: string) => {
      setDraft(value);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => commit(value), delay);
    },
    [commit, delay],
  );

  useEffect(() => () => window.clearTimeout(timer.current), []);

  return { text: draft ?? urlValue, query: urlValue, onChange, clear: () => commit("") };
}

export function useUrlEnum<T extends string>(key: string, allowed: readonly T[], fallback: T): [T, (v: T) => void] {
  const [params, setParams] = useSearchParams();
  const raw = params.get(key);
  const value = allowed.includes(raw as T) ? (raw as T) : fallback;
  const set = useCallback(
    (v: T) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (v === fallback) next.delete(key);
          else next.set(key, v);
          return next;
        },
        { replace: true },
      ),
    [fallback, key, setParams],
  );
  return [value, set];
}
