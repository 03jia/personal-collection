import { beforeEach, describe, expect, it, vi } from "vitest";

const { queryMock } = vi.hoisted(() => ({ queryMock: vi.fn() }));

vi.mock("./client", async () => {
  const { drizzle } = await import("drizzle-orm/node-postgres");
  return { getDb: () => drizzle({ query: queryMock } as never) };
});

import { getPublicSettings } from "./user-settings";

const userA = "33333333-3333-4333-8333-333333333333";
type Query = { text: string };

describe("public settings", () => {
  beforeEach(() => {
    queryMock.mockReset();
  });

  it("reads user_settings once, in parallel with the AI accounts, both scoped to the user", async () => {
    const pending: (() => void)[] = [];
    queryMock.mockImplementation(
      (query: Query) =>
        new Promise((resolve) => {
          pending.push(() =>
            resolve({
              rows: query.text.includes('from "user_settings"')
                ? [["小方", null, "提示词", "acc-1"]]
                : [],
            }),
          );
        }),
    );
    const result = getPublicSettings(userA);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(queryMock).toHaveBeenCalledTimes(2);
    for (const run of pending) run();

    expect(await result).toEqual({
      displayName: "小方",
      avatarUrl: null,
      aiPrompt: "提示词",
      aiActiveAccountId: "acc-1",
      aiAccounts: [],
    });
    const calls = queryMock.mock.calls as [Query, unknown[]][];
    expect(calls.filter(([query]) => query.text.includes('from "user_settings"'))).toHaveLength(1);
    for (const [query, params] of calls) {
      expect(query.text).toContain('"user_id" = $1');
      expect(params[0]).toBe(userA);
    }
  });
});
