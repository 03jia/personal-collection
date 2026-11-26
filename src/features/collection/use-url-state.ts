"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import type { CollectionKind } from "@/lib/kinds";
import {
  parseCollectionUrlState,
  serializeCollectionUrlState,
  type CollectionUrlState,
} from "./url-state";

export function useCollectionUrlState(
  kind: CollectionKind,
  fallback: CollectionUrlState,
  initialState?: CollectionUrlState,
): {
  state: CollectionUrlState;
  update: (patch: Partial<CollectionUrlState>, mode: "push" | "replace") => void;
} {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);
  const initialRef = useRef(initialState);

  useEffect(() => {
    setMounted(true);
  }, []);

  const state = useMemo(() => {
    if (!mounted && initialRef.current) {
      return { ...fallback, ...initialRef.current };
    }
    return { ...fallback, ...parseCollectionUrlState(searchParams, kind) };
  }, [mounted, searchParams, kind, fallback]);

  const update = useCallback(
    (patch: Partial<CollectionUrlState>, mode: "push" | "replace") => {
      const currentState =
        typeof window === "undefined"
          ? state
          : {
              ...fallback,
              ...parseCollectionUrlState(new URLSearchParams(window.location.search), kind),
            };
      const merged = { ...currentState, ...patch };
      if (merged.tab === fallback.tab) delete merged.tab;

      const url = `${pathname}${serializeCollectionUrlState(merged, kind)}`;
      const current = `${window.location.pathname}${window.location.search}`;
      if (url === current) return;

      if (mode === "push") window.history.pushState(null, "", url);
      else window.history.replaceState(null, "", url);
    },
    [state, pathname, kind, fallback],
  );

  return { state, update };
}
