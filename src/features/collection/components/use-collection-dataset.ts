"use client";

import { createContext, useCallback, useEffect } from "react";
import { COLLECTION_MEMORY_LIMIT, type CollectionKind } from "@/lib/kinds";
import { createDatasetStore, type DatasetSeed } from "@/lib/use-dataset";
import { allowPrefetch } from "@/lib/allow-prefetch";
import { withFolderCounts } from "@/lib/folder-counts";
import { weekStart } from "@/lib/shanghai-calendar";
import type { Bookmark, Folder, SitePreview } from "@/server/db/bookmarks";
import { readCollectionDataset } from "../reads";
import { collectionCache } from "./collection-cache";

export const FolderGroups = createContext<ReadonlyMap<string, Bookmark[]> | undefined>(undefined);

type Snapshot = Extract<Awaited<ReturnType<typeof readCollectionDataset>>, { ok: true }>;
const store = createDatasetStore<Bookmark, Snapshot, CollectionKind>(
  collectionCache, (userId, kind) => readCollectionDataset(userId, kind),
);
export const getCachedCollectionDataset = store.getCached;

function summarize(items: Bookmark[], folders: Folder[], kind: CollectionKind, fetchedAt: number): Snapshot {
  const counts = new Map<string | null, number>();
  const tags = new Map<string, number>();
  const since = weekStart().getTime();
  let thisWeek = 0;
  for (const item of items) {
    counts.set(item.folderId, (counts.get(item.folderId) ?? 0) + 1);
    for (const tag of item.tags) tags.set(tag, (tags.get(tag) ?? 0) + 1);
    if (Date.parse(item.createdAt) >= since) thisWeek++;
  }
  return {
    ok: true, fetchedAt,
    items: items.length > COLLECTION_MEMORY_LIMIT ? null : items,
    folders: withFolderCounts(folders, counts),
    unfiledCount: counts.get(null) ?? 0,
    tags: Array.from(tags, ([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    stats: { total: items.length, thisWeek },
    savedExternalIds: kind === "skill" ? items.flatMap(item => item.externalId ? [item.externalId] : []) : [],
    partialCount: kind === "skill" ? items.filter(item => item.meta.partial === true).length : 0,
  };
}

export function useCollectionDataset(
  props: DatasetSeed<Bookmark> & { folders?: Folder[]; initialPreviews?: SitePreview[] },
  kind: CollectionKind,
) {
  const state = store.useDataset(props, kind, (items, at, previous) =>
    summarize(items, previous?.folders ?? props.folders ?? [], kind, at));
  const { refresh, fresh, expired } = state;
  const previewOnly = Boolean(props.initialPreviews && !fresh && !expired);
  const savedAt = props.initialFetchedAt;
  const prefetch = useCallback(() => {
    if (allowPrefetch()) void refresh(true);
  }, [refresh]);

  useEffect(() => {
    if (!previewOnly) return;
    // 触屏没有悬停预热的机会，页面加载完成后补齐。桌面端等浏览意图或过期再读。
    const touch = window.matchMedia?.("(hover: none) and (pointer: coarse)").matches;
    function recheck() {
      if (touch || (savedAt && !collectionCache.isFresh({ savedAt }))) prefetch();
    }
    if (touch && document.readyState !== "complete") window.addEventListener("load", prefetch, { once: true });
    else recheck();
    window.addEventListener("focus", recheck);
    window.addEventListener("online", recheck);
    return () => {
      window.removeEventListener("load", prefetch);
      window.removeEventListener("focus", recheck);
      window.removeEventListener("online", recheck);
    };
  }, [previewOnly, savedAt, prefetch]);

  return { ...state, prefetch: previewOnly ? prefetch : undefined };
}
