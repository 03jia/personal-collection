import { beforeEach, describe, expect, it, vi } from "vitest";

const { queryMock } = vi.hoisted(() => ({ queryMock: vi.fn() }));

vi.mock("./client", async () => {
  const { drizzle } = await import("drizzle-orm/node-postgres");
  return { getDb: () => drizzle({ query: queryMock } as never) };
});

import { getAiSettings, getPublicSettings } from "./user-settings";

const userA = "33333333-3333-4333-8333-333333333333";
type Query = { text: string };

describe("public settings", () => {
  beforeEach(() => {
    queryMock.mockReset();
  });

  it("reads only the profile columns in one user-scoped query, without touching AI data", async () => {
    queryMock.mockResolvedValue({ rows: [["小方", null]] });

    expect(await getPublicSettings(userA)).toEqual({ displayName: "小方", avatarUrl: null });
    expect(queryMock).toHaveBeenCalledTimes(1);
    const [query, params] = queryMock.mock.calls[0] as [Query, unknown[]];
    expect(query.text).toContain('from "user_settings"');
    expect(query.text).not.toMatch(/ai_/);
    expect(query.text).toContain('"user_id" = $1');
    expect(params[0]).toBe(userA);
  });

  it("falls back to empty values when the user has no settings row", async () => {
    queryMock.mockResolvedValue({ rows: [] });
    expect(await getPublicSettings(userA)).toEqual({ displayName: null, avatarUrl: null });
  });
});

describe("AI settings", () => {
  beforeEach(() => {
    queryMock.mockReset();
  });

  it("reads user_settings once, in parallel with the AI accounts, scoped to the user and without key ciphertext", async () => {
    const pending: (() => void)[] = [];
    queryMock.mockImplementation(
      (query: Query) =>
        new Promise((resolve) => {
          pending.push(() =>
            resolve({ rows: query.text.includes('from "user_settings"') ? [["提示词", "acc-1"]] : [] }),
          );
        }),
    );
    const result = getAiSettings(userA);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(queryMock).toHaveBeenCalledTimes(2);
    for (const run of pending) run();

    expect(await result).toEqual({ accounts: [], activeId: "acc-1", prompt: "提示词" });
    const calls = queryMock.mock.calls as [Query, unknown[]][];
    expect(calls.filter(([query]) => query.text.includes('from "user_settings"'))).toHaveLength(1);
    for (const [query, params] of calls) {
      expect(query.text).toContain('"user_id" = $1');
      expect(query.text).not.toContain("key_encrypted");
      expect(params[0]).toBe(userA);
    }
  });
});
