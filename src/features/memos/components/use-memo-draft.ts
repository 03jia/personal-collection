"use client";

import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { MEMO_BODY_MAX, MEMO_TITLE_MAX } from "../schema";

const prefix = "pc.memos.draft.v1:";
const resetKey = "pc.memos.draft-reset";
const resetEvent = "pc:memo-drafts-cleared";
const emptyDraft = { title: "", body: "", tags: [] as string[] };
const draftSchema = z.object({
  title: z.string().max(MEMO_TITLE_MAX).optional().default(""),
  body: z.string().max(MEMO_BODY_MAX),
  tags: z.array(z.string().min(1).max(20).refine((tag) => tag === tag.trim())).max(8)
    .refine((tags) => new Set(tags).size === tags.length),
}).strict();
type Draft = z.infer<typeof draftSchema>;
type StorageStatus = "saved" | "restored" | "unavailable" | null;

export function clearMemoDrafts() {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index));
    for (const key of keys) if (key?.startsWith(prefix)) localStorage.removeItem(key);
    localStorage.setItem(resetKey, String(Date.now()));
  } catch {
    // Browser storage may be disabled; logout must remain available.
  }
  window.dispatchEvent(new Event(resetEvent));
}

export function useMemoDraft(userId: string, entry: "note" | "todo") {
  const key = `${prefix}${userId}:${entry}`;
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [ready, setReady] = useState(false);
  const [storageStatus, setStorageStatus] = useState<StorageStatus>(null);
  const current = useRef<Draft>(emptyDraft);
  const loadedRaw = useRef<string | null>(null);
  const loadedKey = useRef<string | null>(null);
  const loggedOut = useRef(false);

  useEffect(() => {
    loggedOut.current = false;
    let restored = emptyDraft;
    let restoredRaw: string | null = null;
    let status: StorageStatus = null;
    try {
      const raw = localStorage.getItem(key);
      if (raw !== null) {
        restored = draftSchema.parse(JSON.parse(raw));
        restoredRaw = raw;
        if (restored.title || restored.body || restored.tags.length) status = "restored";
      }
    } catch {
      status = "unavailable";
    }
    current.current = restored;
    loadedRaw.current = restoredRaw;
    loadedKey.current = key;
    setDraft(restored);
    setStorageStatus(status);
    setReady(true);

    function reset() {
      loggedOut.current = true;
      current.current = emptyDraft;
      loadedRaw.current = null;
      setDraft(emptyDraft);
      setStorageStatus(null);
    }
    function onStorage(event: StorageEvent) {
      if (event.key === resetKey || event.key === null) reset();
    }
    window.addEventListener(resetEvent, reset);
    window.addEventListener("storage", onStorage);
    return () => {
      loadedKey.current = null;
      window.removeEventListener(resetEvent, reset);
      window.removeEventListener("storage", onStorage);
    };
  }, [key]);

  function update(next: Draft) {
    if (loadedKey.current !== key) return;
    current.current = next;
    setDraft(next);
    try {
      if (loggedOut.current) throw new Error("Draft storage ended on logout");
      if (next.title || next.body || next.tags.length) {
        const serialized = JSON.stringify(next);
        localStorage.setItem(key, serialized);
        loadedRaw.current = serialized;
        setStorageStatus("saved");
      } else {
        localStorage.removeItem(key);
        loadedRaw.current = null;
        setStorageStatus(null);
      }
    } catch {
      setStorageStatus("unavailable");
    }
  }

  function clearDraft() {
    try {
      // A successful request must not erase a newer draft from another tab.
      const stored = localStorage.getItem(key);
      if (stored !== null && (stored === loadedRaw.current || stored === JSON.stringify(current.current))) {
        localStorage.removeItem(key);
      }
      setStorageStatus(null);
    } catch {
      setStorageStatus("unavailable");
    }
    current.current = emptyDraft;
    loadedRaw.current = null;
    setDraft(emptyDraft);
  }

  return {
    ...draft, ready, storageStatus, clearDraft,
    setTitle: (title: string) => update({ ...current.current, title }),
    setBody: (body: string) => update({ ...current.current, body }),
    setTags: (tags: string[]) => update({ ...current.current, tags }),
  };
}
