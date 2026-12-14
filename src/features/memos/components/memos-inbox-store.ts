"use client";

import { useEffect, useSyncExternalStore } from "react";
import { subscribeChanges } from "@/lib/cache-sync";
import { SESSION_EXPIRED_EVENT } from "@/lib/read-api";
import { subscribeMemoCache } from "./memo-cache";

const counts = new Map<string, number>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function setMemosInbox(userId: string, count: number) {
  if (counts.get(userId) === count) return;
  counts.set(userId, count);
  listeners.forEach(listener => listener());
}

export function clearMemosInbox(userId?: string) {
  if (userId === undefined) counts.clear();
  else counts.delete(userId);
  listeners.forEach(listener => listener());
}

if (typeof window !== "undefined") {
  subscribeMemoCache(() => clearMemosInbox());
  window.addEventListener(SESSION_EXPIRED_EVENT, event => clearMemosInbox((event as CustomEvent).detail));
}

export function useMemosInbox(userId?: string, fallback?: number) {
  useEffect(() => {
    if (userId) return subscribeChanges(userId, "memos", () => clearMemosInbox(userId));
  }, [userId]);
  return useSyncExternalStore(subscribe, () => userId ? counts.get(userId) ?? fallback : fallback, () => fallback);
}
