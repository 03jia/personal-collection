import { expect, it } from "vitest";
import type { Memo } from "@/server/db/memos";
import { computeMemoDays, computeMemoTags, computeMemoTotals, filterMemos } from "./filter";

const range = { createdFrom: "2026-10-31T16:00:00.000Z", createdBefore: "2026-11-01T16:00:00.000Z" };
const note: Memo = {
  id: "a", userId: "u", title: null, body: "A🌱B 50%", status: "note", sourceUrl: null, tags: ["x"],
  createdAt: "2026-10-01T00:00:00.000Z", updatedAt: range.createdFrom, doneAt: null, pinnedAt: range.createdFrom,
};
const inbox: Memo = { ...note, id: "b", status: "inbox", createdAt: range.createdFrom, pinnedAt: null, body: "todo", sourceUrl: "https://Example.com" };
const done: Memo = { ...inbox, id: "c", status: "done", createdAt: range.createdBefore, sourceUrl: null };
const items = [inbox, note, done];

it("orders pins first, breaks ties by descending id and filters all five views", () => {
  expect(filterMemos(items, {})).toEqual([note, done, inbox]);
  for (const item of items) expect(filterMemos(items, { status: item.status })).toEqual([item]);
  expect(filterMemos(items, range)).toEqual([inbox]);
  const newer = { ...note, id: "d", pinnedAt: range.createdBefore };
  expect(filterMemos([...items, newer, { ...inbox, id: "z" }], {}).map(item => item.id)).toEqual(["d", "a", "c", "z", "b"]);
});

it("scopes same-name tags and accepts legacy links", () => {
  expect(filterMemos(items, { tag: "x" })).toHaveLength(3);
  expect(filterMemos(items, { tag: "x", tagType: "note" })).toEqual([note]);
  expect(filterMemos(items, { tag: "x", tagType: "todo" })).toEqual([done, inbox]);
  expect(computeMemoTags(items)).toEqual([{ type: "todo", name: "x", count: 2 }, { type: "note", name: "x", count: 1 }]);
});

it("matches ILIKE wildcards, escapes, unicode and case across body or source", () => {
  expect(filterMemos(items, { q: " EXAMPLE " })).toEqual([inbox]);
  expect(filterMemos(items, { q: "a_b" })).toEqual([note]);
  expect(filterMemos(items, { q: "a%%%50" })).toEqual([note]);
  expect(filterMemos(items, { q: "\\%" })).toEqual([note]);
  expect(filterMemos(items, { q: "\\_" })).toEqual([]);
  const titled = { ...note, id: "t", title: "周会行动清单", body: "不含关键字的正文" };
  expect(filterMemos([...items, titled], { q: "行动清单" })).toEqual([titled]);
});

it("counts half-open days in device time and retains the earliest record outside the month", () => {
  expect(computeMemoTotals(items, range)).toEqual({ note: 1, inbox: 1, done: 1, today: 1 });
  expect(computeMemoDays(items, range, "Asia/Shanghai")).toEqual({
    firstCreatedAt: note.createdAt, days: [{ date: "2026-11-01", inbox: 1, total: 1 }],
  });
  expect(computeMemoDays(items, range, "UTC").days[0].date).toBe("2026-10-31");
  expect(computeMemoDays([], range, "UTC")).toEqual({ firstCreatedAt: null, days: [] });
  expect(computeMemoTags([])).toEqual([]);
  expect(computeMemoTotals([], range)).toEqual({ note: 0, inbox: 0, done: 0, today: 0 });
});
