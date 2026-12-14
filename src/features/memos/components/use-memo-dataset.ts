"use client";

import { useCallback, useEffect, useState } from "react";
import { createWriteTracker, subscribeChanges } from "@/lib/cache-sync";
import { notifyFailure } from "@/lib/action-feedback";
import { SESSION_EXPIRED_EVENT } from "@/lib/read-api";
import type { Memo } from "@/server/db/memos";
import { MEMO_MEMORY_LIMIT } from "../schema";
import { readMemoDataset } from "../reads";
import {
  clearMemoCache, isMemoCacheEpochCurrent, isMemoCacheFresh,
  requestMemoPage, subscribeMemoCache,
} from "./memo-cache";

type Snapshot = Extract<Awaited<ReturnType<typeof readMemoDataset>>, { ok: true }>;
type Seed = {
  userId: string;
  initialFetchedAt?: number;
  initialDataset?: Memo[];
};

// 回访复用后台读取或本地写入后的最新版本。
const trackers = new Map<string, ReturnType<typeof createWriteTracker>>();
const snapshots = new Map<string, Snapshot>();
// 首屏数据不一定经过后台刷新，搜索也应能复用页面当前的数据集。
const seeds = new Map<string, Pick<Snapshot, "items" | "fetchedAt">>();
export function getCachedMemoDataset(userId: string) {
  const key = userId;
  const seed = seeds.get(key);
  const latest = snapshots.get(key);
  return (latest && latest.fetchedAt > (seed?.fetchedAt ?? 0) ? latest : seed)?.items ?? undefined;
}

if (typeof window !== "undefined") subscribeMemoCache(() => { snapshots.clear(); trackers.clear(); seeds.clear(); });

export function useMemoDataset(props: Seed) {
  const { userId, initialDataset, initialFetchedAt = 0 } = props;
  const key = userId;
  const [updated, setUpdated] = useState(() => ({ userId, value: snapshots.get(userId) }));
  const [lastSync, setLastSync] = useState<{ userId: string; at: number }>();
  const [expiredUser, setExpiredUser] = useState<string>();
  const expired = expiredUser === userId;
  const snapshot = updated.userId === userId ? updated.value : snapshots.get(userId);
  const fresh = snapshot && snapshot.fetchedAt > initialFetchedAt ? snapshot : undefined;
  const dataset = expired ? undefined : fresh ? fresh.items ?? undefined : initialDataset;
  const fetchedAt = Math.max(fresh?.fetchedAt ?? initialFetchedAt, lastSync?.userId === userId ? lastSync.at : 0);

  useEffect(() => {
    if (expired) seeds.delete(key);
    else seeds.set(key, { items: initialDataset ?? null, fetchedAt: initialFetchedAt });
  }, [key, expired, initialDataset, initialFetchedAt]);

  function patch(update: (items: Memo[]) => Memo[], optimistic = false) {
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
      const value: Snapshot = { ok: true, items: items.length > MEMO_MEMORY_LIMIT ? null : items, fetchedAt };
      snapshots.set(key, value);
      setUpdated({ userId, value });
    }, () => latest()?.items ?? undefined, optimistic);
  }

  const refresh = useCallback(async function refreshDataset() {
    if (expired) return;
    const tracker = trackers.get(key);
    if (tracker?.defer(refreshDataset)) return;
    const version = tracker?.version ?? 0;
    const { result, epoch } = await requestMemoPage("dataset:" + userId + ":" + version, 0, () => readMemoDataset(userId));
    if (!isMemoCacheEpochCurrent(epoch)) return;
    if ((trackers.get(key)?.version ?? 0) !== version) return;
    if (!result.ok) {
      if (result.code === "UNAUTHENTICATED") {
        clearMemoCache();
        setExpiredUser(userId);
      }
      notifyFailure(result);
      return;
    }

    const previous = snapshots.get(userId);
    if (previous && previous.fetchedAt > result.fetchedAt) return;
    snapshots.set(userId, result);
    setLastSync({ userId, at: Date.now() });
    setUpdated({ userId, value: result });
  }, [expired, key, userId]);

  useEffect(() => subscribeChanges(userId, "memos", refresh), [userId, refresh]);

  useEffect(() => {
    const expire = (event: Event) => {
      if ((event as CustomEvent).detail !== userId) return;
      clearMemoCache();
      setExpiredUser(userId);
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, expire);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, expire);
  }, [userId]);

  useEffect(() => {
    if (!dataset || expired) return;
    const check = () => {
      if (!isMemoCacheFresh({ savedAt: fetchedAt })) void refresh();
    };
    check();
    window.addEventListener("focus", check);
    return () => window.removeEventListener("focus", check);
  }, [dataset, expired, fetchedAt, refresh]);

  return { dataset, fresh, expired, refresh, patch };
}
