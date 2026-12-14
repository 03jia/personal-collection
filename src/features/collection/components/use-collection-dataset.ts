"use client";

import { createContext, useCallback, useEffect, useState } from "react";
import { COLLECTION_MEMORY_LIMIT, type CollectionKind } from "@/lib/kinds";
import { createWriteTracker, subscribeChanges } from "@/lib/cache-sync";
import { notifyFailure } from "@/lib/action-feedback";
import { SESSION_EXPIRED_EVENT } from "@/lib/read-api";
import type { Bookmark, Folder } from "@/server/db/bookmarks";
import { readCollectionDataset } from "../reads";
import {
  clearCollectionCache, isCollectionCacheEpochCurrent, isCollectionCacheFresh,
  requestCollectionPage, subscribeCollectionCache,
} from "./collection-cache";

export const FolderGroups = createContext<ReadonlyMap<string, Bookmark[]> | undefined>(undefined);

type Snapshot = Extract<Awaited<ReturnType<typeof readCollectionDataset>>, { ok: true }>;
type Seed = {
  userId: string;
  initialFetchedAt?: number;
  initialDataset?: Bookmark[];
  folders?: Folder[];
};

// 回访复用后台读取或本地写入后的最新版本。
const trackers = new Map<string, ReturnType<typeof createWriteTracker>>();
const snapshots = new Map<string, Snapshot>();
// 首屏数据不一定经过后台刷新，搜索也应能复用页面当前的数据集。
const seeds = new Map<string, Pick<Snapshot, "items" | "fetchedAt">>();
export function getCachedCollectionDataset(userId: string, kind: CollectionKind) {
  const key = JSON.stringify([userId, kind]);
  const seed = seeds.get(key);
  const latest = snapshots.get(key);
  return (latest && latest.fetchedAt > (seed?.fetchedAt ?? 0) ? latest : seed)?.items ?? undefined;
}

if (typeof window !== "undefined") subscribeCollectionCache(() => { snapshots.clear(); trackers.clear(); seeds.clear(); });

function summarize(items: Bookmark[], folders: Folder[], kind: CollectionKind, fetchedAt: number): Snapshot {
  const counts = new Map<string | null, number>();
  const tags = new Map<string, number>();
  const weekStart = Date.now() - 7 * 86400000;
  let thisWeek = 0;
  for (const item of items) {
    counts.set(item.folderId, (counts.get(item.folderId) ?? 0) + 1);
    for (const tag of item.tags) tags.set(tag, (tags.get(tag) ?? 0) + 1);
    if (Date.parse(item.createdAt) >= weekStart) thisWeek++;
  }
  return {
    ok: true, fetchedAt,
    items: items.length > COLLECTION_MEMORY_LIMIT ? null : items,
    folders: folders.map(folder => ({ ...folder, count: counts.get(folder.id) ?? 0 })),
    unfiledCount: counts.get(null) ?? 0,
    tags: Array.from(tags, ([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    stats: { total: items.length, thisWeek },
    savedExternalIds: kind === "skill" ? items.flatMap(item => item.externalId ? [item.externalId] : []) : [],
    partialCount: kind === "skill" ? items.filter(item => item.meta.partial === true).length : 0,
  };
}

export function useCollectionDataset(props: Seed, kind: CollectionKind) {
  const { userId, initialDataset, initialFetchedAt = 0 } = props;
  const key = JSON.stringify([userId, kind]);
  const [updated, setUpdated] = useState(() => ({ key, value: snapshots.get(key) }));
  const [lastSync, setLastSync] = useState(0);
  const [expiredUser, setExpiredUser] = useState<string>();
  const expired = expiredUser === userId;
  const fresh = updated.key === key && updated.value && updated.value.fetchedAt > initialFetchedAt ? updated.value : undefined;
  const dataset = expired ? undefined : fresh ? fresh.items ?? undefined : initialDataset;
  const fetchedAt = fresh?.fetchedAt ?? initialFetchedAt;

  useEffect(() => {
    if (expired) seeds.delete(key);
    else seeds.set(key, { items: initialDataset ?? null, fetchedAt: initialFetchedAt });
  }, [key, expired, initialDataset, initialFetchedAt]);

  function patch(update: (items: Bookmark[]) => Bookmark[], optimistic = false) {
    const latest = () => {
      const value = snapshots.get(key);
      return value && value.fetchedAt > initialFetchedAt ? value : undefined;
    };
    const snapshot = latest();
    const before = snapshot ? snapshot.items : dataset;
    if (!before || expired) return;
    const tracker = trackers.get(key) ?? createWriteTracker();
    trackers.set(key, tracker);
    return tracker.patch(before, update, items => {
      const fetchedAt = Math.max(Date.now(), initialFetchedAt + 1);
      const value = summarize(items, latest()?.folders ?? props.folders ?? [], kind, fetchedAt);
      snapshots.set(key, value);
      setUpdated({ key, value });
    }, () => latest()?.items ?? undefined, optimistic);
  }

  const refresh = useCallback(async function refreshDataset() {
    if (expired) return;
    const tracker = trackers.get(key);
    if (tracker?.defer(refreshDataset)) return;
    const version = tracker?.version ?? 0;
    const { result, epoch } = await requestCollectionPage(key + ":" + version, 0, () => readCollectionDataset(userId, kind));
    if (!isCollectionCacheEpochCurrent(epoch)) return;
    if ((trackers.get(key)?.version ?? 0) !== version) return;
    if (!result.ok) {
      if (result.code === "UNAUTHENTICATED") {
        clearCollectionCache();
        setExpiredUser(userId);
      }
      notifyFailure(result);
      return;
    }
    snapshots.set(key, result);
    setLastSync(Date.now());
    setUpdated({ key, value: result });
  }, [expired, key, userId, kind]);

  useEffect(() => subscribeChanges(userId, kind, refresh), [userId, kind, refresh]);

  useEffect(() => {
    const expire = (event: Event) => {
      if ((event as CustomEvent).detail !== userId) return;
      clearCollectionCache();
      setExpiredUser(userId);
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, expire);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, expire);
  }, [userId]);

  useEffect(() => {
    if (!dataset || expired) return;
    const check = () => {
      if (!isCollectionCacheFresh({ savedAt: Math.max(lastSync, fetchedAt) })) void refresh();
    };
    check();
    window.addEventListener("focus", check);
    return () => window.removeEventListener("focus", check);
  }, [dataset, expired, fetchedAt, lastSync, refresh]);

  return { dataset, fresh, expired, refresh, patch };
}
