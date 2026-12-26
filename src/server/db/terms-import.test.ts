import { beforeEach, expect, it, vi } from "vitest";
import { importTerms, type ImportTermDbEntry } from "./terms-import";

const query = vi.hoisted(() => vi.fn());
vi.mock("./client", async () => {
  const { drizzle } = await import("drizzle-orm/node-postgres");
  return { getDb: () => drizzle({ query } as never) };
});

const userId = "owner";
const entry: ImportTermDbEntry = {
  title: "CLS", summary: "偏移", note: "检查尺寸", tags: [], externalId: "cls", meta: {}, folderPath: [],
};

beforeEach(() => {
  query.mockReset().mockResolvedValue({ rows: [] });
});

it("skips existing and repeated terms without creating unused folders", async () => {
  query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [["old", "cls"]] });
  const entries = [{ ...entry, folderPath: ["无用"] }, entry];
  expect(await importTerms({ userId, entries, conflictMode: "skip" }))
    .toEqual({ created: 0, updated: 0, skipped: 2, foldersCreated: 0 });
  expect(query.mock.calls.map(([config]) => config.text.split(" ")[0])).toEqual(["begin", "select", "commit"]);
  expect(query.mock.calls[1][1]).toEqual([userId, "term", "cls"]);
});

it("reuses parent folders, creates shared paths once and counts actual writes", async () => {
  const entries = [
    entry,
    { ...entry, title: "LCP", externalId: "lcp", folderPath: ["前端", "性能"] },
    { ...entry, title: "INP", externalId: "inp", folderPath: ["前端", "性能"] },
    { ...entry, title: "重复", externalId: "inp", folderPath: ["不创建"] },
  ];
  for (const rows of [
    [], [["old", "cls"]], [["parent", "前端", null, 0]], [["child", "性能", "parent"]],
    [["old"]], [["new"]], [],
  ]) query.mockResolvedValueOnce({ rows });

  expect(await importTerms({ userId, entries, conflictMode: "overwrite" }))
    .toEqual({ created: 1, updated: 1, skipped: 2, foldersCreated: 1 });
  expect(query.mock.calls[2][1]).toEqual([userId, "term"]);
  expect(query.mock.calls[3][1]).toEqual(expect.arrayContaining(["parent", "性能", userId, "term"]));
  const [update, params] = query.mock.calls[4];
  expect(update.text).toMatch(/update .*where .*"user_id".*"kind".*"id".*"external_id"/);
  expect(update.text).not.toContain('"folder_id"');
  expect(params).toEqual(expect.arrayContaining([userId, "term", "old", "cls"]));
  const [insert, values] = query.mock.calls[5];
  expect(insert.text).toContain("on conflict do nothing");
  expect(values).toEqual(expect.arrayContaining(["child", "INP", "LCP", expect.stringMatching(/^term:\/\//)]));
  expect(values).not.toContain("重复");
});

it("resolves a concurrently inserted folder before moving an overwritten record", async () => {
  for (const rows of [
    [], [["old", "cls"]], [], [], [["concurrent", "前端", null, 0]], [["old"]], [],
  ]) query.mockResolvedValueOnce({ rows });
  const entries = [{ ...entry, folderPath: ["前端"] }];
  expect(await importTerms({ userId, entries, conflictMode: "overwrite" }))
    .toEqual({ created: 0, updated: 1, skipped: 0, foldersCreated: 0 });
  expect(query.mock.calls[5][0].text).toContain('"folder_id" =');
  expect(query.mock.calls[5][1]).toContain("concurrent");
});

it("rolls back instead of silently filing a child under an unresolved path", async () => {
  const entries = [{ ...entry, folderPath: ["前端", "性能"] }];
  await expect(importTerms({ userId, entries, conflictMode: "skip" })).rejects.toThrow("无法确定术语所属文件夹");
  expect(query.mock.calls.at(-1)?.[0].text).toBe("rollback");
});
