import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { queryMock } = vi.hoisted(() => ({ queryMock: vi.fn() }));

vi.mock("./client", async () => {
  const { drizzle } = await import("drizzle-orm/node-postgres");
  return { getDb: () => drizzle({ query: queryMock } as never) };
});

import { deleteFolder, getCollectionOverview, listFolders, renameFolder } from "./folders";

const userA = "33333333-3333-4333-8333-333333333333";
type Query = { text: string };

function respond(folderRows: unknown[][], countRows: unknown[][]) {
  queryMock.mockImplementation(async (query: Query) => ({
    rows: query.text.includes('from "folders"') ? folderRows : countRows,
  }));
}

function queries() {
  return queryMock.mock.calls as [Query, unknown[]][];
}

describe("folder changes", () => {
  beforeEach(() => { queryMock.mockReset(); });
  const id = "22222222-2222-4222-8222-222222222222";

  it("checks owner, kind and current name in a single rename, allowing a retry", async () => {
    queryMock.mockResolvedValueOnce({ rows: [[id]] }).mockResolvedValueOnce({ rows: [] });
    expect(await renameFolder(userA, "prompt", id, "原名", "新名")).toBe(true);
    expect(queries()).toHaveLength(1);
    const [[query, params]] = queries();
    expect(query.text).toMatch(/update "folders".*where .*"id".*"user_id".*"kind".*"name" in .* returning/);
    expect(params).toEqual(["新名", id, userA, "prompt", "原名", "新名"]);
    expect(await renameFolder(userA, "prompt", id, "原名", "新名")).toBe(false);
  });

  it("deletes only the confirmed folder and reports when it changed or disappeared", async () => {
    queryMock.mockResolvedValueOnce({ rows: [] });
    expect(await deleteFolder(userA, "skill", id, "原名")).toBe(false);
    expect(queries()).toHaveLength(1);
    const [[query, params]] = queries();
    expect(query.text).toMatch(/delete from "folders".*where .*"id".*"user_id".*"kind".*"name" = .* returning/);
    expect(params).toEqual([id, userA, "skill", "原名"]);
  });
});

describe("collection overview", () => {
  beforeEach(() => {
    queryMock.mockReset();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T15:30:00+08:00"));
  });
  afterEach(() => vi.useRealTimers());

  it("returns zero counts for an empty collection", async () => {
    respond([], []);
    expect(await getCollectionOverview(userA, "site")).toEqual({
      folders: [],
      unfiledCount: 0,
      stats: { total: 0, thisWeek: 0 },
    });
    expect(queryMock).toHaveBeenCalledTimes(2);
  });

  it("derives unfiled, total and this-week counts from one grouped bookmark query", async () => {
    respond([["f1", "设计", null, 0]], [[null, 4, 1], ["f1", 2, 2]]);
    expect(await getCollectionOverview(userA, "site")).toEqual({
      folders: [{ id: "f1", name: "设计", parentId: null, position: 0, count: 2 }],
      unfiledCount: 4,
      stats: { total: 6, thisWeek: 3 },
    });
    const counts = queries().filter(([query]) => query.text.includes('from "bookmarks"'));
    expect(counts).toHaveLength(1);
    expect(counts[0][0].text).toContain('group by "bookmarks"."folder_id"');
    expect(counts[0][0].text).toContain('count(*) filter (where "created_at" >=');
  });

  it("rolls nested folder counts up the subtree and keeps empty folders at zero", async () => {
    respond(
      [
        ["root", "根", null, 0],
        ["child", "子", "root", 0],
        ["leaf", "孙", "child", 0],
        ["empty", "空", null, 1],
      ],
      [["root", 1, 0], ["child", 2, 0], ["leaf", 3, 0]],
    );
    const { folders } = await getCollectionOverview(userA, "site");
    expect(Object.fromEntries(folders.map((folder) => [folder.id, folder.count]))).toEqual({
      root: 6,
      child: 5,
      leaf: 3,
      empty: 0,
    });
  });

  it("starts this week at Shanghai midnight six days ago", async () => {
    respond([], []);
    await getCollectionOverview(userA, "site");
    const [, params] = queries().find(([query]) => query.text.includes('from "bookmarks"'))!;
    expect(params).toContain(new Date("2026-12-04T00:00:00+08:00").toISOString());
  });

  it("scopes both queries to the user and kind", async () => {
    respond([], []);
    await getCollectionOverview(userA, "skill");
    expect(queryMock).toHaveBeenCalledTimes(2);
    for (const [query, params] of queries()) {
      expect(query.text).toMatch(/"user_id" = \$\d+ and "\w+"\."kind" = \$\d+/);
      expect(params).toEqual(expect.arrayContaining([userA, "skill"]));
    }
  });

  it("issues the folder and count queries in parallel", async () => {
    const pending: ((value: { rows: unknown[] }) => void)[] = [];
    queryMock.mockImplementation(() => new Promise((resolve) => pending.push(resolve)));
    const result = getCollectionOverview(userA, "site");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(queryMock).toHaveBeenCalledTimes(2);
    for (const resolve of pending) resolve({ rows: [] });
    await result;
  });

  it("keeps listFolders returning the folder list for other callers", async () => {
    respond([["f1", "设计", null, 0]], [["f1", 2, 0]]);
    expect(await listFolders(userA, "site")).toEqual([
      { id: "f1", name: "设计", parentId: null, position: 0, count: 2 },
    ]);
  });
});
