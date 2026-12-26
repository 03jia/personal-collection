"use client";

import { useCallback, useEffect, useState } from "react";
import { createWriteTracker, subscribeChanges } from "./cache-sync";
import { notifyFailure } from "./action-feedback";
import { SESSION_EXPIRED_EVENT } from "./read-api";
import type { createPageCache } from "./page-cache";
import type { CollectionKind } from "./kinds";

export type DatasetSeed<T> = { userId: string; initialDataset?: T[]; initialFetchedAt?: number };
type Failure = { ok: false; message: string; code?: string };
type Snapshot<T> = { ok: true; items: T[] | null; fetchedAt: number };
type Cache<T> = Pick<ReturnType<typeof createPageCache<T>>, "clear" | "request" | "isCurrent" | "isFresh" | "subscribe">;

/** 每个业务域各自持有缓存；只共享快照更新、失效和乐观写入的规则。 */
export function createDatasetStore<T extends { id: string }, S extends Snapshot<T>, D extends CollectionKind | "memos">(
  cache: Cache<T>,
  read: (userId: string, domain: D) => Promise<S | Failure>,
) {
  const trackers = new Map<string, ReturnType<typeof createWriteTracker>>();
  // 全局搜索与页面只保留同一份最新数据。首屏没有后台刷新附带的汇总字段。
  const snapshots = new Map<string, { items: T[] | null; serverAt: number; result?: S }>();
  const keyOf = (userId: string, domain: D) => JSON.stringify([userId, domain]);

  if (typeof window !== "undefined") cache.subscribe(() => {
    snapshots.clear();
    trackers.clear();
  });

  function getCached(userId: string, domain: D) {
    return snapshots.get(keyOf(userId, domain))?.items ?? undefined;
  }

  function useDataset(
    { userId, initialDataset, initialFetchedAt = 0 }: DatasetSeed<T>,
    domain: D,
    summarize: (items: T[], fetchedAt: number, previous?: S) => S,
  ) {
    const key = keyOf(userId, domain);
    const [updated, setUpdated] = useState(() => ({ key, value: snapshots.get(key)?.result }));
    const [lastSync, setLastSync] = useState<{ key: string; at: number }>();
    const [expiredUser, setExpiredUser] = useState<string>();
    const expired = expiredUser === userId;
    const snapshot = updated.key === key ? updated.value : snapshots.get(key)?.result;
    const fresh = !expired && snapshot && snapshot.fetchedAt > initialFetchedAt ? snapshot : undefined;
    const dataset = expired ? undefined : fresh ? fresh.items ?? undefined : initialDataset;
    const fetchedAt = Math.max(fresh?.fetchedAt ?? initialFetchedAt, lastSync?.key === key ? lastSync.at : 0);

    useEffect(() => {
      if (expired) return;
      const stored = snapshots.get(key);
      if (stored && (stored.result?.fetchedAt ?? stored.serverAt) > initialFetchedAt) return;
      snapshots.set(key, { items: initialDataset ?? null, serverAt: initialFetchedAt });
    }, [key, expired, initialDataset, initialFetchedAt]);

    function patch(update: (items: T[]) => T[], optimistic = false) {
      const latest = () => {
        const value = snapshots.get(key)?.result;
        return value && value.fetchedAt > initialFetchedAt ? value : undefined;
      };
      const previous = latest();
      const before = previous ? previous.items : dataset;
      if (!before || expired) return;
      const tracker = trackers.get(key) ?? createWriteTracker();
      trackers.set(key, tracker);
      return tracker.patch(before, update, items => {
        // 仅用服务器时间比较快照顺序，本机时钟只用于计算刷新间隔。
        const serverAt = snapshots.get(key)?.serverAt ?? initialFetchedAt;
        const value = summarize(items, Math.max(serverAt, initialFetchedAt + 1), latest());
        snapshots.set(key, { items: value.items, serverAt, result: value });
        setLastSync({ key, at: Date.now() });
        setUpdated({ key, value });
      }, () => latest()?.items ?? undefined, optimistic);
    }

    const refresh = useCallback(async function refreshDataset(silent = false) {
      if (expired) return;
      const tracker = trackers.get(key);
      if (tracker?.defer(refreshDataset)) return;
      const version = tracker?.version ?? 0;
      const { result, epoch } = await cache.request("dataset:" + key + ":" + version, 0, () => read(userId, domain));
      if (!cache.isCurrent(epoch) || (trackers.get(key)?.version ?? 0) !== version) return;
      if (!result.ok) {
        if (result.code === "UNAUTHENTICATED") {
          cache.clear();
          setExpiredUser(userId);
        }
        if (!silent || result.code === "UNAUTHENTICATED") notifyFailure(result);
        return;
      }
      if ((snapshots.get(key)?.serverAt ?? 0) > result.fetchedAt) return;
      snapshots.set(key, { items: result.items, serverAt: result.fetchedAt, result });
      setLastSync({ key, at: Date.now() });
      setUpdated({ key, value: result });
    }, [expired, key, userId, domain]);

    useEffect(() => subscribeChanges(userId, domain, refresh), [userId, domain, refresh]);

    useEffect(() => {
      const expire = (event: Event) => {
        if ((event as CustomEvent).detail !== userId) return;
        cache.clear();
        setExpiredUser(userId);
      };
      window.addEventListener(SESSION_EXPIRED_EVENT, expire);
      return () => window.removeEventListener(SESSION_EXPIRED_EVENT, expire);
    }, [userId]);

    useEffect(() => {
      if (!dataset || expired) return;
      const check = () => {
        if (!cache.isFresh({ savedAt: fetchedAt })) void refresh();
      };
      check();
      window.addEventListener("focus", check);
      return () => window.removeEventListener("focus", check);
    }, [dataset, expired, fetchedAt, refresh]);

    return { dataset, fresh, expired, refresh, patch };
  }

  return { getCached, useDataset };
}
