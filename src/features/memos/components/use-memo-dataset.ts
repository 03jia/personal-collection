"use client";

import { useCallback, useEffect, useState } from "react";
import { notifyFailure } from "@/lib/action-feedback";
import { SESSION_EXPIRED_EVENT } from "@/lib/read-api";
import type { Memo } from "@/server/db/memos";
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

// SSR 首屏由 Next 路由复用。这里只保留后台 GET 取得的更新版本，回访不能让旧 RSC 覆盖新数据。
const snapshots = new Map<string, Snapshot>();
if (typeof window !== "undefined") subscribeMemoCache(() => snapshots.clear());

export function useMemoDataset(props: Seed) {
  const { userId, initialDataset, initialFetchedAt = 0 } = props;
  const [updated, setUpdated] = useState(() => ({ userId, value: snapshots.get(userId) }));
  const [lastSync, setLastSync] = useState<{ userId: string; at: number }>();
  const [expiredUser, setExpiredUser] = useState<string>();
  const expired = expiredUser === userId;
  const snapshot = updated.userId === userId ? updated.value : snapshots.get(userId);
  const fresh = snapshot && snapshot.fetchedAt > initialFetchedAt ? snapshot : undefined;
  const dataset = expired ? undefined : fresh ? fresh.items ?? undefined : initialDataset;
  const fetchedAt = Math.max(fresh?.fetchedAt ?? initialFetchedAt, lastSync?.userId === userId ? lastSync.at : 0);

  const refresh = useCallback(async () => {
    if (expired) return;
    const { result, epoch } = await requestMemoPage("dataset:" + userId, 0, () => readMemoDataset(userId));
    if (!isMemoCacheEpochCurrent(epoch)) return;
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
  }, [expired, userId]);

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

  return { dataset, fresh, expired, refresh };
}
