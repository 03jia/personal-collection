// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { readBackup } from "./backup";

const query = vi.hoisted(() => vi.fn());

vi.mock("./client", async () => {
  const { drizzle } = await import("drizzle-orm/node-postgres");
  return { getDb: () => drizzle({ query } as never) };
});

const owner = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  query.mockReset().mockResolvedValue({ rows: [] });
});

it.each(["html", "json"] as const)("uses one read-only snapshot for all %s rows", async (format) => {
  await readBackup(owner, format);
  const calls = query.mock.calls;
  const statements = calls.map(([config]) => config.text);
  expect(statements[0]).toBe("begin isolation level repeatable read read only");
  expect(statements.at(-1)).toBe("commit");
  const tables = statements.slice(1, -1).map(text => text.match(/from "(\w+)"/)?.[1]);
  expect(tables).toEqual(format === "html" ? ["folders", "bookmarks"] : ["folders", "bookmarks", "memos"]);
  for (const [config, params] of calls.slice(1, -1)) {
    expect(config.text).toContain('"user_id" = $1');
    expect(params).toEqual(format === "html" ? [owner, "site"] : [owner]);
  }
});

it("rolls back the snapshot if reading bookmarks fails", async () => {
  query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [] })
    .mockRejectedValueOnce(new Error("read interrupted"));
  await expect(readBackup(owner, "json")).rejects.toThrow();
  expect(query.mock.calls.map(([config]) => config.text.split(" ")[0])).toEqual([
    "begin", "select", "select", "rollback",
  ]);
});
