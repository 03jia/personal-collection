"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { parseMemoUrlState, serializeMemoUrlState, type MemoUrlState } from "./url-state";

export function useMemoUrlState(initialState: MemoUrlState) {
  const params = useSearchParams();
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);
  const search = params.toString();
  const state = useMemo(() => mounted ? parseMemoUrlState(new URLSearchParams(search)) : initialState,
    [mounted, search, initialState]);

  useEffect(() => { setMounted(true); }, []);

  const update = useCallback((patch: Partial<MemoUrlState>, mode: "push" | "replace") => {
    const current = parseMemoUrlState(new URLSearchParams(window.location.search));
    const next = parseMemoUrlState(new URLSearchParams(serializeMemoUrlState({ ...current, ...patch })));
    const url = `${pathname}${serializeMemoUrlState(next)}${window.location.hash}`;
    if (url === `${window.location.pathname}${window.location.search}${window.location.hash}`) return;
    if (mode === "push") window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
  }, [pathname]);

  return { state, update };
}
