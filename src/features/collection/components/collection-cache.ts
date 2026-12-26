"use client";

import { COLLECTION_PAGE_SIZE } from "@/lib/kinds";
import { createPageCache, type PageEntry } from "@/lib/page-cache";
import type { Bookmark } from "@/server/db/bookmarks";

export type CollectionCacheEntry = PageEntry<Bookmark>;
export type StoredCollectionCacheEntry = CollectionCacheEntry & { savedAt: number };

export const collectionCache = createPageCache<Bookmark>(COLLECTION_PAGE_SIZE, true);

export const {
  get: getCollectionCache,
  set: setCollectionCache,
  clear: clearCollectionCache,
  request: requestCollectionPage,
  subscribe: subscribeCollectionCache,
  getEpoch: getCollectionCacheEpoch,
  isCurrent: isCollectionCacheEpochCurrent,
  isFresh: isCollectionCacheFresh,
} = collectionCache;
