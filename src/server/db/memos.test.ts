import { beforeEach, describe, expect, it, vi } from "vitest";

const { queryMock } = vi.hoisted(() => ({ queryMock: vi.fn() }));

vi.mock("./client", async () => {
  const { drizzle } = await import("drizzle-orm/node-postgres");
  return { getDb: () => drizzle({ query: queryMock } as never) };
});

import { countMemos, countMemoTotals, deleteMemo, exportMemos, getFirstMemoCreatedAt, listMemoDataset, listMemos, listMemoTags, listMemoDays, renameMemoTag, setMemoPinned, setMemoStatus, syncMemo, updateMemo } from "./memos";

const userB = "11111111-1111-4111-8111-111111111111";
const memoA = "22222222-2222-4222-8222-222222222222";

describe("memo queries", () => {
  it("publishes complete small datasets and switches to paging for long text or too many records", async () => {
    const time = "2026-12-01T01:00:00.000Z";
    const row = [memoA, userB, null, "中".repeat(5000), null, [], "note", null, null, time, time];
    queryMock.mockResolvedValueOnce({ rows: [row] })
      .mockResolvedValueOnce({ rows: [row, row] })
      .mockResolvedValueOnce({ rows: Array(150).fill(row) });
    expect(await listMemoDataset(userB, 1)).toHaveLength(1);
    expect(await listMemoDataset(userB, 1)).toBeNull();
    const result = await listMemoDataset(userB);
    expect(result?.length ?? null).toBeNull();
  });
  it("retries a stable id without overwriting an existing memo, and reads conflicts only for its owner", async () => {
    const input = { id: memoA, userId: userB, body: "本机记录", sourceUrl: null, tags: [], status: "note" as const, createdAt: new Date("2026-12-01T01:00:00Z") };
    expect(await syncMemo(input)).toBeNull();
    const [insert, select] = queryMock.mock.calls;
    expect(insert[0].text).toContain('on conflict ("id") do nothing');
    expect(insert[0].text).not.toContain("do update");
    expect(insert[1]).toEqual(expect.arrayContaining([memoA, userB, input.createdAt.toISOString()]));
    expect(select[0].text).toMatch(/where \("memos"\."id" = \$1 and "memos"\."user_id" = \$2\)/);
    expect(select[1]).toEqual([memoA, userB, 1]);
  });

  it("returns the canonical cloud memo after a response was lost, preserving cloud edits", async () => {
    const time = "2026-12-01T01:00:00.000Z";
    queryMock.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [[memoA, userB, "云端标题", "云端已编辑", null, [], "note", null, null, time, time]] });
    const result = await syncMemo({ id: memoA, userId: userB, title: "旧标题", body: "旧的本机正文", sourceUrl: null, tags: [], status: "note", createdAt: new Date(time) });
    expect(result).toMatchObject({ id: memoA, userId: userB, title: "云端标题", body: "云端已编辑" });
  });
  it("sorts pinned notes before ordinary records in SQL, before applying pagination", async () => {
    await listMemos({ userId: userB, status: "note", q: "灵感", tag: "阅读", limit: 20, offset: 20 });
    const [query, params] = queryMock.mock.calls[0];
    expect(query.text).toContain('order by "memos"."pinned_at" desc nulls last, "memos"."created_at" desc, "memos"."id" desc limit');
    expect(query.text).toContain('"memos"."user_id" = $1');
    expect(params).toEqual([userB, "note", "阅读", "%灵感%", "%灵感%", "%灵感%", 20, 20]);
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
    queryMock.mockResolvedValueOnce({ rows: [[memoA, userB, null, "灵感", null, [], "note", null, pin, pin, pin]] });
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

  it("checks editable fields atomically, allowing an identical retry but no stale overwrite", async () => {
    const original = { title: null, body: "打开编辑器时的正文", sourceUrl: null, tags: ["初始"] };
    const input = { title: "新标题", body: "改后", sourceUrl: "https://example.com", tags: ["新标签"], original };
    expect(await updateMemo(userB, memoA, input)).toBeNull();
    expect(queryMock).toHaveBeenCalledTimes(1);
    const [query, params] = queryMock.mock.calls[0];
    const where = query.text.split(" where ")[1].split(" returning ")[0];
    expect(where).toMatch(/"memos"\."id" = \$\d+ and "memos"\."user_id" = \$\d+ and/);
    expect(where).toContain('"memos"."title" is null');
    expect(where).toContain('"memos"."source_url" is null');
    expect(where).toMatch(/"memos"\."body" = \$\d+ and "memos"\."source_url" is null and "memos"\."tags" = \$\d+/);
    expect(where).toContain(" or ");
    expect(where).not.toMatch(/status|pinned_at|updated_at/);
    expect(params).toEqual(expect.arrayContaining([userB, memoA, original.body, input.title, input.body, input.sourceUrl]));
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

  it("groups the current user's tags by note/todo, counting both pending and completed todos", async () => {
    queryMock.mockResolvedValueOnce({ rows: [["note", "阅读", 3], ["todo", "阅读", 1]] });

    expect(await listMemoTags(userB)).toEqual([
      { type: "note", name: "阅读", count: 3 },
      { type: "todo", name: "阅读", count: 1 },
    ]);
    const [query, params] = queryMock.mock.calls[0];
    expect(query.text).toContain('unnest("memos"."tags")');
    expect(query.text).toContain('where "memos"."user_id" = $1');
    expect(query.text).toContain("case when");
    expect(query.text).toContain("'note' else 'todo' end");
    expect(query.text).toContain("group by type, tag");
    expect(query.text).toContain('order by count(*) desc, tag asc');
    expect(params).toEqual([userB]);
  });

  it.each(["note", "todo"] as const)("renames %s tags only within the current user/type, merging duplicates in original order", async (type) => {
    queryMock.mockResolvedValueOnce({ rows: [{ id: memoA }] });
    expect(await renameMemoTag(userB, type, "阅读", "学习")).toBe(1);
    const [query, params] = queryMock.mock.calls[0];
    expect(query.text).toContain('array_replace("memos"."tags"');
    expect(query.text).toContain("group by tag");
    expect(query.text).toContain("min(ord)");
    expect(query.text).toContain('"memos"."user_id" =');
    expect(query.text).toContain(type === "note" ? '"memos"."status" =' : '"memos"."status" in');
    expect(params.slice(-1)[0]).toBe("阅读");
    expect(params).toEqual(expect.arrayContaining([userB, ...(type === "note" ? ["note"] : ["inbox", "done"])]));
    expect(query.text).not.toContain('"body" =');
    expect(query.text).not.toContain('"status" = $1');
  });

  it("uses the todo tag category in all-record lists and counts without including notes", async () => {
    await listMemos({ userId: userB, tag: "工作", tagType: "todo" });
    await countMemos({ userId: userB, tag: "工作", tagType: "todo" });
    for (const [query, params] of queryMock.mock.calls) {
      expect(query.text).toContain('"memos"."status" in');
      expect(params).toEqual(expect.arrayContaining([userB, "inbox", "done", "工作"]));
    }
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
      expect(query.text).toContain('"memos"."title" ilike $4');
      expect(query.text).toContain('"memos"."body" ilike $5');
      expect(query.text).toContain('"memos"."source_url" ilike $6');
      expect(params.slice(0, 6)).toEqual([userB, "inbox", "待办", "%水费%", "%水费%", "%水费%"]);
    }
    expect(list[1].slice(6)).toEqual([20, 20]);
  });

  it("does not add keyword conditions for whitespace and preserves existing wildcard semantics", async () => {
    await listMemos({ userId: userB, status: "done", q: "   " });
    await countMemos({ userId: userB, status: "inbox", q: "a_b%" });

    expect(queryMock.mock.calls[0][0].text).not.toContain("ilike");
    expect(queryMock.mock.calls[0][1]).toEqual([userB, "done"]);
    expect(queryMock.mock.calls[1][1]).toEqual([userB, "inbox", "%a_b%%", "%a_b%%", "%a_b%%"]);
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

describe("memo totals", () => {
  beforeEach(() => {
    queryMock.mockReset();
  });

  it("counts all three statuses and the given day for the owner in one query", async () => {
    const range = { createdFrom: "2026-12-09T16:00:00.000Z", createdBefore: "2026-12-10T16:00:00.000Z" };
    queryMock.mockResolvedValueOnce({ rows: [[2, 3, 4, 5]] });
    expect(await countMemoTotals(userB, range)).toEqual({ note: 2, inbox: 3, done: 4, today: 5 });
    expect(queryMock).toHaveBeenCalledTimes(1);
    const [query, params] = queryMock.mock.calls[0];
    expect(query.text).toContain(`count(*) filter (where "status" = 'note')`);
    expect(query.text).toContain(`count(*) filter (where "status" = 'inbox')`);
    expect(query.text).toContain(`count(*) filter (where "status" = 'done')`);
    expect(query.text).toContain('"created_at" >=');
    expect(query.text).toContain('"created_at" <');
    expect(query.text).toContain('"memos"."user_id" = $');
    expect(params).toHaveLength(3);
    expect(params).toContain(userB);
  });
});
