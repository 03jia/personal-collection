"use client";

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

const MAX_ENTRIES = 50;
const cache = new Map<string, CollectionCacheEntry>();
const inFlight = new Map<string, { promise: Promise<PageResponse<unknown>>; epoch: number }>();
let epoch = 0;

function isBrowser() {
  return typeof window !== "undefined";
}

export function getCollectionCache(key: string): CollectionCacheEntry | undefined {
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
  cache.delete(key);
  cache.set(key, entry);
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
}

export function isCollectionCacheEpochCurrent(value: number): boolean {
  return value === epoch;
}

export function requestCollectionPage<T>(
  key: string,
  page: number,
  task: () => Promise<T>,
): Promise<PageResponse<T>> {
  if (!isBrowser()) {
    return task().then((result) => ({ result, epoch }));
  }

  const requestKey = `${key}\u0000${page}`;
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
