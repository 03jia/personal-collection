import { beforeEach, describe, expect, it, vi } from "vitest";

const { queryMock } = vi.hoisted(() => ({ queryMock: vi.fn() }));

vi.mock("./client", async () => {
  const { drizzle } = await import("drizzle-orm/node-postgres");
  return { getDb: () => drizzle({ query: queryMock } as never) };
});

import { countMemos, deleteMemo, exportMemos, getFirstMemoCreatedAt, listMemos, listMemoTags, listMemoDays, setMemoPinned, setMemoStatus, updateMemo } from "./memos";

const userB = "11111111-1111-4111-8111-111111111111";
const memoA = "22222222-2222-4222-8222-222222222222";

describe("memo queries", () => {
  it("sorts pinned notes before ordinary records in SQL, before applying pagination", async () => {
    await listMemos({ userId: userB, status: "note", q: "灵感", tag: "阅读", limit: 20, offset: 20 });
    const [query, params] = queryMock.mock.calls[0];
    expect(query.text).toContain('order by "memos"."pinned_at" desc nulls last, "memos"."created_at" desc, "memos"."id" desc limit');
    expect(query.text).toContain('"memos"."user_id" = $1');
    expect(params).toEqual([userB, "note", "阅读", "%灵感%", "%灵感%", 20, 20]);
  });

  it("pins only a current user's note and preserves its first pin time on repeated requests", async () => {
    expect(await setMemoPinned(userB, memoA, true)).toBeNull();
    const [query, params] = queryMock.mock.calls[0];
    expect(query.text).toContain('coalesce("memos"."pinned_at", now())');
    expect(query.text).toMatch(/where \("memos"\."id" = \$\d+ and "memos"\."user_id" = \$\d+ and "memos"\."status" = \$\d+\)/);
    expect(params.slice(-3)).toEqual([memoA, userB, "note"]);
    expect(query.text).not.toContain('"body" =');
    expect(query.text).not.toContain('"created_at" =');
    await setMemoPinned(userB, memoA, false);
    expect(queryMock.mock.calls[1][1]).toEqual(expect.arrayContaining([null, memoA, userB, "note"]));
  });

  it("serializes pin timestamps and retains them when editing a note", async () => {
    const pin = "2026-12-01T01:00:00.000Z";
    queryMock.mockResolvedValueOnce({ rows: [[memoA, userB, "灵感", null, [], "note", null, pin, pin, pin]] });
    expect(await setMemoPinned(userB, memoA, true)).toMatchObject({ pinnedAt: pin, status: "note" });
    await updateMemo(userB, memoA, { body: "补充灵感", sourceUrl: null, tags: [] });
    expect(queryMock.mock.calls[1][0].text).not.toContain('"pinned_at" =');
    await updateMemo(userB, memoA, { body: "普通编辑", sourceUrl: null, tags: [] });
    expect(queryMock.mock.calls[2][0].text).not.toContain('"pinned_at" =');
  });

  it.each(["inbox", "done"] as const)("changes %s only for an existing todo, never for a note", async (status) => {
    await setMemoStatus(userB, memoA, status);
    const [query, params] = queryMock.mock.calls[0];
    expect(query.text).toMatch(/where \("memos"\."id" = \$\d+ and "memos"\."user_id" = \$\d+ and "memos"\."status" in \(\$\d+, \$\d+\)\)/);
    expect(params.slice(-4)).toEqual([memoA, userB, "inbox", "done"]);
    expect(query.text).not.toContain('"body" =');
    expect(query.text).not.toContain('"pinned_at" =');
  });
  it("filters plain notes without changing or classifying legacy records", async () => {
    await listMemos({ userId: userB, status: "note", limit: 20 });
    expect(queryMock.mock.calls[0][1]).toEqual([userB, "note", 20]);
  });

  it("edits only content and preserves type, completion and pinning even with stale extra properties", async () => {
    await updateMemo(userB, memoA, { body: "原始内容", sourceUrl: null, tags: ["设计"], status: "done" } as never);
    const [query, params] = queryMock.mock.calls[0];
    expect(query.text).not.toContain('"status" =');
    expect(query.text).not.toContain('"done_at" =');
    expect(query.text).not.toContain('"pinned_at" =');
    expect(params).toEqual(expect.arrayContaining(["原始内容", memoA, userB]));
  });

  beforeEach(() => {
    queryMock.mockReset();
    queryMock.mockResolvedValue({ rows: [] });
  });

  it("reads only the current user's earliest creation time and returns null without records", async () => {
    queryMock.mockResolvedValueOnce({ rows: [["2026-10-13T16:30:00.000Z"]] });
    expect(await getFirstMemoCreatedAt(userB)).toBe("2026-10-13T16:30:00.000Z");
    expect(await getFirstMemoCreatedAt(userB)).toBeNull();
    for (const [query, params] of queryMock.mock.calls) {
      expect(query.text).toContain('where "memos"."user_id" = $1');
      expect(query.text).toContain('order by "memos"."created_at" asc limit');
      expect(query.text).not.toContain('"status"');
      expect(params).toEqual([userB, 1]);
    }
  });

  it("aggregates daily inbox/total counts in the device time zone without pagination or status filters", async () => {
    queryMock.mockResolvedValueOnce({ rows: [["2026-11-29", 2, 5]] });
    const input = { userId: userB, timeZone: "Asia/Shanghai", createdFrom: "2026-10-31T16:00:00.000Z", createdBefore: "2026-11-30T16:00:00.000Z" };
    expect(await listMemoDays(input)).toEqual([{ date: "2026-11-29", inbox: 2, total: 5 }]);
    const [query, params] = queryMock.mock.calls[0];
    expect(query.text).toContain('"created_at" at time zone');
    expect(query.text).toContain("count(*) filter");
    expect(query.text).toContain('"memos"."user_id" =');
    expect(query.text).toContain('"memos"."created_at" >=');
    expect(query.text).toContain('"memos"."created_at" <');
    expect(query.text).toContain("group by 1 order by 1");
    expect(query.text).not.toContain("limit");
    expect(params).toEqual(expect.arrayContaining([userB, "Asia/Shanghai", input.createdFrom, input.createdBefore]));
  });

  it("limits tag statistics to the current user and orders by count descending then name", async () => {
    queryMock.mockResolvedValueOnce({ rows: [["待办", 3], ["阅读", 1]] });

    expect(await listMemoTags(userB)).toEqual([
      { name: "待办", count: 3 },
      { name: "阅读", count: 1 },
    ]);
    const [query, params] = queryMock.mock.calls[0];
    expect(query.text).toContain('unnest("memos"."tags")');
    expect(query.text).toContain('where "memos"."user_id" = $1');
    expect(query.text).toContain('order by count(*) desc, tag asc');
    expect(params).toEqual([userB]);
  });

  it("scopes updates, status changes and deletes by both id and user and reports zero rows", async () => {
    expect(await updateMemo(userB, memoA, { body: "测试", sourceUrl: null, tags: [] })).toBeNull();
    expect(await setMemoStatus(userB, memoA, "done")).toBeNull();
    expect(await deleteMemo(userB, memoA)).toBe(false);

    for (const [query, params] of queryMock.mock.calls) {
      expect(query.text).toMatch(/where \("memos"\."id" = \$\d+ and "memos"\."user_id" = \$\d+/);
      expect(params).toEqual(expect.arrayContaining([memoA, userB]));
    }
  });

  it("scopes lists by user and status and pages both states in creation order", async () => {
    await listMemos({ userId: userB, status: "inbox", limit: 20 });
    await listMemos({ userId: userB, status: "done", limit: 20 });

    for (const [query, params] of queryMock.mock.calls) {
      expect(query.text).toContain('order by "memos"."pinned_at" desc nulls last, "memos"."created_at" desc, "memos"."id" desc');
      expect(query.text).not.toContain('"memos"."done_at" desc');
      expect(query.text).toContain('"memos"."user_id" = $1');
      expect(params[0]).toBe(userB);
    }
  });

  it("uses the same user, status, exact tag and Chinese substring conditions for lists and counts", async () => {
    const input = { userId: userB, status: "inbox" as const, q: "  水费  ", tag: "待办" };
    await listMemos({ ...input, limit: 20, offset: 20 });
    await countMemos(input);

    const [list, count] = queryMock.mock.calls;
    for (const [query, params] of [list, count]) {
      expect(query.text).toContain('"memos"."user_id" = $1');
      expect(query.text).toContain('"memos"."status" = $2');
      expect(query.text).toContain('$3 = any("memos"."tags")');
      expect(query.text).toContain('"memos"."body" ilike $4');
      expect(query.text).toContain('"memos"."source_url" ilike $5');
      expect(params.slice(0, 5)).toEqual([userB, "inbox", "待办", "%水费%", "%水费%"]);
    }
    expect(list[1].slice(5)).toEqual([20, 20]);
  });

  it("does not add keyword conditions for whitespace and preserves existing wildcard semantics", async () => {
    await listMemos({ userId: userB, status: "done", q: "   " });
    await countMemos({ userId: userB, status: "inbox", q: "a_b%" });

    expect(queryMock.mock.calls[0][0].text).not.toContain("ilike");
    expect(queryMock.mock.calls[0][1]).toEqual([userB, "done"]);
    expect(queryMock.mock.calls[1][1]).toEqual([userB, "inbox", "%a_b%%", "%a_b%%"]);
  });

  it("exports all statuses for the current user without a page limit", async () => {
    await exportMemos(userB);
    const [query, params] = queryMock.mock.calls[0];
    expect(query.text).toContain('where "memos"."user_id" = $1');
    expect(params).toEqual([userB]);
    expect(query.text).not.toContain('"status" =');
    expect(query.text).not.toContain("limit");
  });

  it("queries all statuses within a half-open local-day UTC range for both lists and counts", async () => {
    const range = { createdFrom: "2026-11-28T16:00:00.000Z", createdBefore: "2026-11-29T16:00:00.000Z" };
    await listMemos({ userId: userB, ...range, tag: "待办", limit: 20, offset: 20 });
    await countMemos({ userId: userB, ...range, tag: "待办" });

    for (const [query, params] of queryMock.mock.calls) {
      expect(query.text).toContain('"memos"."user_id" = $1');
      expect(query.text).not.toContain('"memos"."status" =');
      expect(query.text).toContain('"memos"."created_at" >=');
      expect(query.text).toContain('"memos"."created_at" <');
      expect(params).toEqual(expect.arrayContaining([userB, "待办", range.createdFrom, range.createdBefore]));
    }
    expect(queryMock.mock.calls[0][1].slice(-2)).toEqual([20, 20]);
  });
});
