"use client";

import { COLLECTION_PAGE_SIZE } from "@/lib/kinds";
import type { Bookmark } from "@/server/db/bookmarks";

export type CollectionCacheEntry = {
  items: Bookmark[];
  total: number;
  pages: number;
};

type PageResponse<T> = {
  result: T;
  epoch: number;
};

export type StoredCollectionCacheEntry = CollectionCacheEntry & { savedAt: number };

const MAX_ENTRIES = 50;
/** 与路由缓存 staleTimes.dynamic 相同：30 秒内写入的条目重新挂载时直接使用，不再后台复查。 */
const FRESH_MS = 30_000;
const cache = new Map<string, StoredCollectionCacheEntry>();
const inFlight = new Map<string, { promise: Promise<PageResponse<unknown>>; epoch: number }>();
let epoch = 0;
const listeners = new Set<() => void>();

export function subscribeCollectionCache(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getCollectionCacheEpoch() {
  return epoch;
}

function isBrowser() {
  return typeof window !== "undefined";
}

export function getCollectionCache(key: string): StoredCollectionCacheEntry | undefined {
  if (!isBrowser()) return undefined;
  const entry = cache.get(key);
  if (!entry) return undefined;
  cache.delete(key);
  cache.set(key, entry);
  return entry;
}

export function setCollectionCache(
  key: string,
  entry: CollectionCacheEntry,
  expectedEpoch = epoch,
): boolean {
  if (!isBrowser() || expectedEpoch !== epoch) return false;
  // 同一轮内，迟到的文件夹预览仍可更新自己的视图，但不能截短已刷新的列表。
  const current = cache.get(key);
  if (current && current.pages > entry.pages) return true;
  cache.delete(key);
  cache.set(key, { ...entry, savedAt: Date.now() });
  while (cache.size > MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
  return true;
}

export function clearCollectionCache(): void {
  cache.clear();
  inFlight.clear();
  epoch += 1;
  listeners.forEach((listener) => listener());
}

export function isCollectionCacheFresh(entry: { savedAt: number }): boolean {
  return Date.now() - entry.savedAt < FRESH_MS;
}

export function isCollectionCacheEpochCurrent(value: number): boolean {
  return value === epoch;
}

export function requestCollectionPage<T>(
  key: string,
  page: number,
  task: () => Promise<T>,
  pageSize = COLLECTION_PAGE_SIZE,
): Promise<PageResponse<T>> {
  if (!isBrowser()) {
    return task().then((result) => ({ result, epoch }));
  }

  const requestKey = `${key}\u0000${page}\u0000${pageSize}`;
  const existing = inFlight.get(requestKey);
  if (existing) return existing.promise as Promise<PageResponse<T>>;

  const requestEpoch = epoch;
  const promise = task().then((result) => ({ result, epoch: requestEpoch }));
  inFlight.set(requestKey, { promise, epoch: requestEpoch });
  const cleanup = () => {
    if (inFlight.get(requestKey)?.promise === promise) inFlight.delete(requestKey);
  };
  promise.then(cleanup, cleanup);
  return promise;
}
