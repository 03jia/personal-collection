"use client";

import { useEffect, useRef } from "react";
import { hasOpenDialog } from "./dialog-layer";

const EDITABLE_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

export function useHotkey(key: string, handler: () => void, enabled = true): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!enabled) return;

    function onKeyDown(event: KeyboardEvent) {
      if (key === "Mod+k") {
        if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "k") return;
      } else if (event.key !== key || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.isComposing || event.keyCode === 229) return;
      if (event.defaultPrevented) return;
      if (hasOpenDialog()) return;

      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable) return;
      if (target && EDITABLE_TAGS.has(target.tagName)) return;

      event.preventDefault();
      handlerRef.current();
    }

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [key, enabled]);
}
