import { beforeEach, describe, expect, it, vi } from "vitest";
import { COLLECTION_MEMORY_LIMIT } from "@/lib/kinds";

const { queryMock } = vi.hoisted(() => ({ queryMock: vi.fn() }));

vi.mock("./client", async () => {
  const { drizzle } = await import("drizzle-orm/node-postgres");
  return { getDb: () => drizzle({ query: queryMock } as never) };
});

import { countBookmarksByKind, listBookmarks, listCollectionDataset, listSitePreviews, updateBookmark } from "./bookmarks";

const userId = "11111111-1111-4111-8111-111111111111";
const id = "22222222-2222-4222-8222-222222222222";
const timestamp = "2026-12-13T23:42:00.000Z";
const meta = { source: "author/repo", skillId: "example", installs: 2 };
const row = [id, "skill", "test-skill", null, "https://example.test/", "Example", null, null, ["设计"], null, null, null, meta, timestamp, timestamp];

describe("collection list projection", () => {
  beforeEach(() => queryMock.mockReset());

  it("checks original or already-submitted fields inside the same owner-scoped UPDATE", async () => {
    queryMock.mockResolvedValueOnce({ rows: [] });
    const original = { title: "旧标题", note: "原文", tags: ["阅读"], folderId: null };
    const result = await updateBookmark(userId, "prompt", id, {
      title: "新标题", note: "正文", tags: [], folderId: null, original,
    });
    expect(result).toBeNull();
    expect(queryMock).toHaveBeenCalledTimes(1);
    const [{ text }, params] = queryMock.mock.calls[0];
    const where = text.split(" where ")[1].split(" returning ")[0];
    for (const key of ["id", "user_id", "kind", "title", "folder_id", "note", "tags"]) {
      expect(where).toContain('"' + key + '"');
    }
    expect(where).toContain(" or ");
    expect(params).toEqual(expect.arrayContaining([userId, id, "prompt", "旧标题", "原文", "正文"]));
  });

  it("returns projected bookmark fields in database title order under the account and kind", async () => {
    queryMock.mockResolvedValueOnce({ rows: [row] });
    await expect(listCollectionDataset(userId, "skill")).resolves.toEqual([{
      id, kind: "skill", externalId: "test-skill", folderId: null, url: "https://example.test/", title: "Example",
      summary: null, note: null, tags: ["设计"], siteName: null, faviconUrl: null, coverUrl: null,
      meta, createdAt: timestamp, updatedAt: timestamp,
    }]);

    const [{ text }, params] = queryMock.mock.calls[0];
    expect(text.split(" from ")[0]).not.toContain('"user_id"');
    expect(text).toContain('"meta" - \'skillMd\'');
    expect(text).toMatch(/where .*"user_id" = \$1 and .*"kind" = \$2/);
    expect(text).toContain('order by "bookmarks"."title" asc, "bookmarks"."id" asc');
    expect(params).toEqual([userId, "skill", COLLECTION_MEMORY_LIMIT + 1]);
  });

  it.each(["recent", "oldest", "title"] as const)("ranks only the owner's direct site previews in %s order", async sort => {
    queryMock.mockResolvedValueOnce({ rows: [] });
    await listSitePreviews(userId, [id], sort);
    const [{ text }, params] = queryMock.mock.calls[0];
    expect(text).toContain('row_number() over (partition by "folder_id"');
    expect(text).toMatch(/"user_id" = \$1 and .*"kind" = \$2/);
    expect(text).toMatch(/"folder_id" is null or .*"folder_id" in/);
    expect(text).not.toMatch(/"(note|summary|meta|tags|external_id)"/);
    expect(text).toContain(sort === "title" ? '"title" asc' : sort === "oldest" ? '"created_at" asc' : '"created_at" desc');
    expect(params).toEqual([userId, "site", id, 4]);
  });

  it("can preview unfiled sites without generating an empty IN clause", async () => {
    queryMock.mockResolvedValueOnce({ rows: [] });
    await listSitePreviews(userId, [], "recent");
    const [{ text }, params] = queryMock.mock.calls[0];
    expect(text).toContain('"folder_id" is null');
    expect(text).not.toContain(' in (');
    expect(params).toEqual([userId, "site", 4]);
  });

  it("accepts exactly the in-memory limit and does not return a partial dataset above it", async () => {
    queryMock.mockResolvedValueOnce({ rows: Array(COLLECTION_MEMORY_LIMIT).fill(row) });
    queryMock.mockResolvedValueOnce({ rows: Array(COLLECTION_MEMORY_LIMIT + 1).fill(row) });
    await expect(listCollectionDataset(userId, "skill")).resolves.toHaveLength(COLLECTION_MEMORY_LIMIT);
    await expect(listCollectionDataset(userId, "skill")).resolves.toBeNull();
  });

  it("falls back to pagination for a small number of long multibyte prompts", async () => {
    const prompt = [...row];
    prompt[1] = "prompt";
    prompt[7] = "中".repeat(20_000);
    queryMock.mockResolvedValueOnce({ rows: Array(40).fill(prompt) });
    const result = await listCollectionDataset(userId, "prompt");
    expect(result?.length ?? null).toBeNull();
  });

  it("leaves title and summary untouched when a partial update omits them", async () => {
    queryMock.mockResolvedValueOnce({ rows: [row] });
    await expect(updateBookmark(userId, "skill", id, { folderId: null, tags: [], note: "编辑备注" })).resolves.toMatchObject({ id, meta, updatedAt: timestamp });
    const [{ text }, params] = queryMock.mock.calls[0];
    expect(text.split(" returning ")[0]).not.toContain('"external_id"');
    expect(text.split(" returning ")[0]).not.toContain('"title"');
    expect(text.split(" returning ")[0]).not.toContain('"summary"');
    expect(text.split(" returning ")[1]).not.toContain('"user_id"');
    expect(text).toContain("skillMd");
    expect(params).toEqual(expect.arrayContaining([userId, "skill", id]));
  });

  it("counts bookmarks by kind under the user with zero defaults", async () => {
    queryMock.mockResolvedValueOnce({
      rows: [
        ["site", 12],
        ["prompt", 4],
        ["unknown", 99],
      ],
    });
    await expect(countBookmarksByKind(userId)).resolves.toEqual({
      site: 12,
      skill: 0,
      prompt: 4,
      term: 0,
    });
    const [{ text }, params] = queryMock.mock.calls[0];
    expect(text).toMatch(/where .*"user_id" = \$1/);
    expect(text).toContain('group by "bookmarks"."kind"');
    expect(params).toEqual([userId]);
  });
});

it("searches term metadata only for terms and scopes the query to its owner", async () => {
  queryMock.mockReset().mockResolvedValue({ rows: [] });
  await listBookmarks({ userId, kind: "term", q: "CLS" });
  await listBookmarks({ userId, kind: "site", q: "CLS" });
  const [{ text }, params] = queryMock.mock.calls[0];
  expect(params.slice(0, 2)).toEqual([userId, "term"]);
  for (const field of ["en", "whenToUse", "caution", "example", "aliases", "related"]) {
    expect(text).toContain(`->>'${field}'`);
    expect(queryMock.mock.calls[1][0].text).not.toContain(`->>'${field}'`);
  }
});

it("updates a supplied term key without changing another owner's record", async () => {
  queryMock.mockReset().mockResolvedValue({ rows: [] });
  await updateBookmark(userId, "term", id, { externalId: "cls", folderId: null, tags: [], note: "检查" });
  const [{ text }, params] = queryMock.mock.calls[0];
  expect(text.split(" returning ")[0]).toContain('"external_id" =');
  expect(params).toEqual(expect.arrayContaining(["cls", userId, "term", id]));
});
