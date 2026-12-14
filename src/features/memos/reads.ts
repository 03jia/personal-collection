import { readApi } from "@/lib/read-api";
import type { Memo, MemoDayCount, MemoTag } from "@/server/db/memos";
import type { MemoDateRange, MemoTotals } from "./schema";
import type { MemoQuery } from "./url-state";

const route = "/api/memos";

export function readMemoDataset(expectedUserId: string) {
  return readApi<{ ok: true; items: Memo[] | null; fetchedAt: number }>(route, { mode: "dataset", expectedUserId });
}

export function readMemos(input: MemoQuery & { offset: number }, expectedUserId: string) {
  return readApi<{ ok: true; items: Memo[]; total: number }>(route, { mode: "list", input, expectedUserId });
}

export function readMemoSummary(input: MemoDateRange, expectedUserId: string) {
  return readApi<{ ok: true; totals: MemoTotals; tags: MemoTag[] }>(route, { mode: "summary", input, expectedUserId });
}

export function readMemoDays(input: MemoDateRange & { timeZone: string }, expectedUserId: string) {
  return readApi<{ ok: true; days: MemoDayCount[]; firstCreatedAt: string | null }>(route, { mode: "days", input, expectedUserId });
}
