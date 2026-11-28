import { beforeEach, describe, expect, it, vi } from "vitest";

const { queryMock } = vi.hoisted(() => ({ queryMock: vi.fn() }));

vi.mock("./client", async () => {
  const { drizzle } = await import("drizzle-orm/node-postgres");
  return { getDb: () => drizzle({ query: queryMock } as never) };
});

import { countMemos, deleteMemo, exportMemos, listMemos, listMemoTags, setMemoStatus, updateMemo } from "./memos";

const userB = "11111111-1111-4111-8111-111111111111";
const memoA = "22222222-2222-4222-8222-222222222222";

describe("memo queries", () => {
  beforeEach(() => {
    queryMock.mockReset();
    queryMock.mockResolvedValue({ rows: [] });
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
      expect(query.text).toMatch(/where \("memos"\."id" = \$\d+ and "memos"\."user_id" = \$\d+\)/);
      expect(params.slice(-2)).toEqual([memoA, userB]);
    }
  });

  it("scopes lists by user and status and orders each state by its correct timestamp", async () => {
    await listMemos({ userId: userB, status: "inbox", limit: 20 });
    await listMemos({ userId: userB, status: "done", limit: 20 });

    const [inbox, done] = queryMock.mock.calls;
    expect(inbox[0].text).toContain('"memos"."created_at" desc');
    expect(done[0].text).toContain('"memos"."done_at" desc');
    for (const [query, params] of queryMock.mock.calls) {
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
});
