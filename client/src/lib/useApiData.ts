"use client";

import { useCallback, useEffect, useState } from "react";
import { api, errorMessage } from "./api";

/** Small fetch hook: loads `path` (when not null) and exposes reload(). */
export function useApiData<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(!!path);

  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    api<T>(path)
      .then((d) => !cancelled && (setData(d), setError("")))
      .catch((err) => !cancelled && setError(errorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [path]);

  const reload = useCallback(async () => {
    if (!path) return;
    try {
      setData(await api<T>(path));
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [path]);

  return { data, error, loading, reload, setData };
}
