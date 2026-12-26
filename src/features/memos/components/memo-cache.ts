"use client";

import { createPageCache, type PageEntry } from "@/lib/page-cache";
import { MEMO_PAGE_SIZE } from "../limits";
import type { Memo } from "@/server/db/memos";

export type MemoCacheEntry = PageEntry<Memo>;
export type StoredMemoCacheEntry = MemoCacheEntry & { savedAt: number };

// 随记以 offset 定位，不合并不同大小的页。
export const memoCache = createPageCache<Memo>(MEMO_PAGE_SIZE);

export const {
  get: getMemoCache,
  set: setMemoCache,
  clear: clearMemoCache,
  request: requestMemoPage,
  subscribe: subscribeMemoCache,
  isCurrent: isMemoCacheEpochCurrent,
  isFresh: isMemoCacheFresh,
} = memoCache;

export function memoCacheKey(userId: string, query: object): string {
  return JSON.stringify([userId, query]);
}
