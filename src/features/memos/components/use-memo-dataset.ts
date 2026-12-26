"use client";

import { createDatasetStore, type DatasetSeed } from "@/lib/use-dataset";
import type { Memo } from "@/server/db/memos";
import { MEMO_MEMORY_LIMIT } from "../limits";
import { readMemoDataset } from "../reads";
import { memoCache } from "./memo-cache";

type Snapshot = Extract<Awaited<ReturnType<typeof readMemoDataset>>, { ok: true }>;
const store = createDatasetStore<Memo, Snapshot, "memos">(memoCache, userId => readMemoDataset(userId));

export function getCachedMemoDataset(userId: string) {
  return store.getCached(userId, "memos");
}

export function useMemoDataset(props: DatasetSeed<Memo>) {
  return store.useDataset(props, "memos", (items, fetchedAt) => ({
    ok: true,
    items: items.length > MEMO_MEMORY_LIMIT ? null : items,
    fetchedAt,
  }));
}
