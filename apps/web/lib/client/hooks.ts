"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiClientError } from "./api";
import { useT } from "@/lib/i18n/client";

/**
 * Fetch JSON from the API with optional polling. Polling pauses while the
 * tab is hidden and never overlaps requests. Database-backed polling is the
 * MVP real-time layer; it can be swapped for WebSockets behind this hook.
 */
export function useApi<T>(path: string | null, opts: { pollMs?: number } = {}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiClientError | null>(null);
  const [loading, setLoading] = useState<boolean>(!!path);
  const inFlight = useRef(false);
  const pathRef = useRef(path);
  pathRef.current = path;

  const load = useCallback(async (silent = false) => {
    const p = pathRef.current;
    if (!p || inFlight.current) return;
    inFlight.current = true;
    if (!silent) setLoading(true);
    try {
      const d = await api<T>(p);
      if (pathRef.current === p) {
        setData(d);
        setError(null);
      }
    } catch (e) {
      if (pathRef.current === p) setError(e instanceof ApiClientError ? e : new ApiClientError(0, "NETWORK_ERROR", String(e)));
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!path) {
      setData(null);
      setLoading(false);
      return;
    }
    // keep showing the previous data while the new path loads (no flicker on filter changes)
    load();
  }, [path, load]);

  useEffect(() => {
    if (!path || !opts.pollMs) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") load(true);
    }, opts.pollMs);
    return () => clearInterval(id);
  }, [path, opts.pollMs, load]);

  return { data, error, loading, reload: () => load(true), setData };
}

/** Localised error message for an API error. */
export function useErrorText() {
  const t = useT();
  return useCallback(
    (e: unknown) => {
      if (e instanceof ApiClientError) {
        const key = `errors.${e.code}`;
        const msg = t(key);
        return msg === key ? t("errors.INTERNAL_ERROR") : msg;
      }
      return t("errors.INTERNAL_ERROR");
    },
    [t],
  );
}

/** Run an async action with loading + error state. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errText = useErrorText();
  const run = useCallback(
    async <R,>(fn: () => Promise<R>): Promise<R | undefined> => {
      setBusy(true);
      setError(null);
      try {
        return await fn();
      } catch (e) {
        setError(errText(e));
        return undefined;
      } finally {
        setBusy(false);
      }
    },
    [errText],
  );
  return { busy, error, setError, run };
}

/** Debounce a fast-changing value (e.g. search input) before it hits the API. */
export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}
