import { keywordMatcher } from "@/lib/keyword-matcher";
import type { Memo, MemoDayCount, MemoTag } from "@/server/db/memos";
import type { MemoDateRange } from "./schema";
import type { MemoQuery } from "./url-state";

export function filterMemos(items: Memo[], query: MemoQuery) {
  const keyword = query.q?.trim();
  const matches = keyword && keywordMatcher(keyword);
  const from = query.createdFrom ? Date.parse(query.createdFrom) : -Infinity;
  const before = query.createdBefore ? Date.parse(query.createdBefore) : Infinity;
  return items.filter((item) => {
    if (query.status && item.status !== query.status) return false;
    if (query.tag) {
      if (!item.tags.includes(query.tag)) return false;
      if (!query.status && query.tagType && (item.status === "note" ? "note" : "todo") !== query.tagType) return false;
    }
    if (query.createdFrom || query.createdBefore) {
      const created = Date.parse(item.createdAt);
      if (created < from || created >= before) return false;
    }
    return !matches || matches(item.title) || matches(item.body) || matches(item.sourceUrl);
  }).sort((a, b) =>
    (b.pinnedAt ?? "").localeCompare(a.pinnedAt ?? "") ||
    b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
}

export function computeMemoTotals(items: Memo[], range: MemoDateRange) {
  const totals = { note: 0, inbox: 0, done: 0, today: 0 };
  const from = Date.parse(range.createdFrom);
  const before = Date.parse(range.createdBefore);
  for (const item of items) {
    totals[item.status]++;
    const created = Date.parse(item.createdAt);
    if (created >= from && created < before) totals.today++;
  }
  return totals;
}

export function computeMemoTags(items: Memo[]) {
  const tags = new Map<string, MemoTag>();
  for (const item of items) {
    const type = item.status === "note" ? "note" : "todo";
    for (const name of item.tags) {
      const key = type + ":" + name;
      const tag = tags.get(key);
      if (tag) tag.count++;
      else tags.set(key, { type, name, count: 1 });
    }
  }
  return [...tags.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export function computeMemoDays(items: Memo[], range: MemoDateRange, timeZone: string) {
  const formatter = new Intl.DateTimeFormat("sv-SE", { timeZone });
  const from = Date.parse(range.createdFrom);
  const before = Date.parse(range.createdBefore);
  const counts = new Map<string, MemoDayCount>();
  let firstCreatedAt: string | null = null;
  for (const item of items) {
    if (!firstCreatedAt || item.createdAt < firstCreatedAt) firstCreatedAt = item.createdAt;
    const created = Date.parse(item.createdAt);
    if (created < from || created >= before) continue;
    const date = formatter.format(created);
    const day = counts.get(date) ?? { date, inbox: 0, total: 0 };
    day.total++;
    if (item.status === "inbox") day.inbox++;
    counts.set(date, day);
  }
  return { firstCreatedAt, days: [...counts.values()].sort((a, b) => a.date.localeCompare(b.date)) };
}
