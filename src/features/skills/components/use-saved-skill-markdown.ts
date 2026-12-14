"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import {
  clearCollectionCache,
  getCollectionCacheEpoch,
  requestCollectionPage,
  subscribeCollectionCache,
} from "@/features/collection/components/collection-cache";
import { notifyFailure } from "@/lib/action-feedback";
import { readSavedSkillDetail } from "../read-skills";

export type SavedSkillDetail = {
  userId: string;
  id: string;
  updatedAt: string;
};

type Result = Awaited<ReturnType<typeof readSavedSkillDetail>>;
type Loaded = Extract<Result, { ok: true }>;

const MAX_CACHED_MARKDOWN = 50;
const cached = new Map<string, Loaded>();

if (typeof window !== "undefined") {
  subscribeCollectionCache(() => cached.clear());
}

async function requestMarkdown(key: string, userId: string, id: string, updatedAt: string) {
  const existing = cached.get(key);
  if (existing) {
    cached.delete(key);
    cached.set(key, existing);
    return existing;
  }

  const { result, epoch } = await requestCollectionPage(key, 0, () => readSavedSkillDetail(userId, id));
  if (result.ok && result.updatedAt === updatedAt && epoch === getCollectionCacheEpoch()) {
    cached.set(key, result);
    if (cached.size > MAX_CACHED_MARKDOWN) {
      const oldest = cached.keys().next().value;
      if (oldest !== undefined) cached.delete(oldest);
    }
  }
  return result;
}

export function useSavedSkillMarkdown(library: SavedSkillDetail | undefined) {
  const { userId, id, updatedAt } = library ?? {};
  const key = library ? `skill-markdown:${JSON.stringify([userId, id, updatedAt])}` : "";
  const epoch = useSyncExternalStore(subscribeCollectionCache, getCollectionCacheEpoch, () => 0);
  const [attempt, setAttempt] = useState(0);
  const [snapshot, setSnapshot] = useState<{
    key: string;
    epoch: number;
    attempt: number;
    result: Result;
  } | null>(null);
  const [expiredKey, setExpiredKey] = useState<string | null>(null);
  const expired = expiredKey === key;

  useEffect(() => {
    if (!userId || !id || !updatedAt || expired) return;

    let active = true;
    void requestMarkdown(key, userId, id, updatedAt).then((result) => {
      if (!active || getCollectionCacheEpoch() !== epoch) return;
      if (!result.ok && result.code === "UNAUTHENTICATED") {
        setExpiredKey(key);
        notifyFailure(result);
        clearCollectionCache();
      }
      setSnapshot({ key, epoch, attempt, result });
    });
    return () => { active = false; };
  }, [key, userId, id, updatedAt, epoch, attempt, expired]);

  const previous = snapshot?.key === key ? snapshot : null;
  const result = previous?.epoch === epoch && previous.attempt === attempt
    ? previous.result
    : cached.get(key);
  const previousMarkdown = previous?.result.ok ? previous.result.skillMd : null;

  return {
    skillMd: expired ? null : result?.ok ? result.skillMd : previousMarkdown,
    loading: Boolean(library && !expired && !result),
    expired,
    error: result && !result.ok ? result.message : null,
    retry: () => setAttempt((value) => value + 1),
  };
}
