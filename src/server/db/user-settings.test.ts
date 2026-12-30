import { beforeEach, describe, expect, it, vi } from "vitest";

const { queryMock } = vi.hoisted(() => ({ queryMock: vi.fn() }));

vi.mock("./client", async () => {
  const { drizzle } = await import("drizzle-orm/node-postgres");
  return { getDb: () => drizzle({ query: queryMock } as never) };
});

import {
  getAiSettings,
  getPublicSettings,
  getUserAvatar,
  saveProfile,
  saveUploadedAvatar,
} from "./user-settings";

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

describe("uploaded avatar settings", () => {
  beforeEach(() => {
    queryMock.mockReset();
  });

  it("reads only avatar blob columns scoped to the user", async () => {
    queryMock.mockResolvedValue({ rows: [["YmFzZTY0", "image/webp"]] });

    expect(await getUserAvatar(userA)).toEqual({ data: "YmFzZTY0", mime: "image/webp" });
    const [query, params] = queryMock.mock.calls[0] as [Query, unknown[]];
    expect(query.text).toContain('"avatar_data"');
    expect(query.text).toContain('"avatar_mime"');
    expect(query.text).toContain('"user_id" = $1');
    expect(params[0]).toBe(userA);

    queryMock.mockResolvedValueOnce({ rows: [[null, null]] });
    expect(await getUserAvatar(userA)).toBeNull();
  });

  it("does not clear a newly uploaded avatar when an older window only changes a name", async () => {
    const avatarUrl = "/api/avatar?v=0123456789ab";
    queryMock.mockResolvedValueOnce({ rows: [["新版", avatarUrl]] });
    expect(await saveProfile(userA, {
      displayName: "新版", avatarUrl: null, original: { displayName: "之前", avatarUrl: null },
    })).toEqual({ displayName: "新版", avatarUrl });
    const sql = queryMock.mock.calls[0][0].text.split("do update set")[1].split(" returning ")[0];
    expect(sql).not.toMatch(/avatar_(data|mime|url)/);
    expect(sql).toMatch(/where .*"display_name"/);
  });

  it("never writes an unchanged external URL, even when supplied in both profile fields", async () => {
    const link = "https://legacy.invalid/a.png";
    queryMock.mockResolvedValueOnce({ rows: [["新名", null]] });
    await saveProfile(userA, {
      displayName: "新名", avatarUrl: link, original: { displayName: "旧名", avatarUrl: link },
    });
    expect(queryMock.mock.calls[0][1]).not.toContain(link);
    expect(queryMock.mock.calls[0][0].text.split("do update set")[1].split(" returning ")[0]).not.toContain("avatar_");
  });

  it("only removes the avatar the user saw and retains an unrelated name change", async () => {
    const avatarUrl = "/api/avatar?v=0123456789ab";
    queryMock.mockResolvedValueOnce({ rows: [] });
    expect(await saveProfile(userA, {
      displayName: "之前", avatarUrl: null, original: { displayName: "之前", avatarUrl },
    })).toBeNull();
    const sql = queryMock.mock.calls[0][0].text.split("do update set")[1].split(" returning ")[0];
    expect(sql).toMatch(/"avatar_data".*where .*"avatar_url"/);
    expect(sql).not.toContain("display_name");
  });

  it("persists uploaded avatar blob and clears it when saveProfile switches away from local avatar", async () => {
    queryMock.mockResolvedValue({ rows: [] });

    await saveUploadedAvatar(userA, {
      data: "YmFzZTY0",
      mime: "image/webp",
      avatarUrl: "/api/avatar?v=0123456789ab",
    });
    expect((queryMock.mock.calls[0][0] as Query).text).toContain('"avatar_data"');

    queryMock.mockClear();
    await saveProfile(userA, {
      displayName: "保持本地头像",
      avatarUrl: "/api/avatar?v=0123456789ab",
    });
    const keepUpdate = (queryMock.mock.calls[0][0] as Query).text.split("do update set")[1] ?? "";
    expect(keepUpdate).not.toContain('"avatar_data"');
    expect(keepUpdate).not.toContain('"avatar_mime"');

    queryMock.mockClear();
    await saveProfile(userA, {
      displayName: "切换外链",
      avatarUrl: "https://example.com/a.png",
    });
    const clearUpdate = (queryMock.mock.calls[0][0] as Query).text.split("do update set")[1] ?? "";
    expect(clearUpdate).toContain('"avatar_data"');
    expect(clearUpdate).toContain('"avatar_mime"');
  });
});
