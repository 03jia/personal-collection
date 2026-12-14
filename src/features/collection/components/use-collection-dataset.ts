"use client";

import { createContext, useCallback, useEffect, useState } from "react";
import type { CollectionKind } from "@/lib/kinds";
import { notifyFailure } from "@/lib/action-feedback";
import { SESSION_EXPIRED_EVENT } from "@/lib/read-api";
import type { Bookmark } from "@/server/db/bookmarks";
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
};

// SSR 首屏由 Next 路由复用。这里只保留后台 GET 取得的更新版本，回访不能让旧 RSC 覆盖新数据。
const snapshots = new Map<string, Snapshot>();
if (typeof window !== "undefined") subscribeCollectionCache(() => snapshots.clear());

export function useCollectionDataset(props: Seed, kind: CollectionKind) {
  const { userId, initialDataset, initialFetchedAt = 0 } = props;
  const key = JSON.stringify([userId, kind]);
  const [updated, setUpdated] = useState(() => ({ key, value: snapshots.get(key) }));
  const [lastSync, setLastSync] = useState(0);
  const [expired, setExpired] = useState(false);
  const fresh = updated.key === key && updated.value && updated.value.fetchedAt > initialFetchedAt ? updated.value : undefined;
  const dataset = fresh ? fresh.items ?? undefined : initialDataset;
  const fetchedAt = fresh?.fetchedAt ?? initialFetchedAt;

  const refresh = useCallback(async () => {
    const { result, epoch } = await requestCollectionPage(key, 0, () => readCollectionDataset(userId, kind));
    if (!isCollectionCacheEpochCurrent(epoch)) return;
    if (!result.ok) {
      if (result.code === "UNAUTHENTICATED") {
        clearCollectionCache();
        setExpired(true);
      }
      notifyFailure(result);
      return;
    }
    snapshots.set(key, result);
    setLastSync(Date.now());
    setUpdated({ key, value: result });
  }, [key, userId, kind]);

  useEffect(() => {
    const expire = (event: Event) => {
      if ((event as CustomEvent).detail !== userId) return;
      clearCollectionCache();
      setExpired(true);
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

  return { dataset, fresh, expired, refresh };
}
