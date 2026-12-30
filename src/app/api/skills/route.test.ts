import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  consumeFetchQuota: vi.fn(),
  searchSkills: vi.fn(),
  fetchSkillDetail: vi.fn(),
  getBookmark: vi.fn(),
  findBookmarkByExternalId: vi.fn(),
}));
const quotaMessage = "请求过于频繁，请稍后再试";

vi.mock("@/server/auth/session", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/server/auth/rate-limit", () => ({
  consumeFetchQuota: mocks.consumeFetchQuota,
  FETCH_QUOTA_MESSAGE: "请求过于频繁，请稍后再试",
}));
vi.mock("@/server/db/bookmarks", () => ({
  getBookmark: mocks.getBookmark,
  findBookmarkByExternalId: mocks.findBookmarkByExternalId,
}));
vi.mock("@/features/skills/skills", () => ({
  searchSkills: mocks.searchSkills,
  fetchSkillDetail: mocks.fetchSkillDetail,
  SkillsError: class extends Error {},
}));

import { GET } from "./route";

const userId = "11111111-1111-4111-8111-111111111111";
const otherUserId = "22222222-2222-4222-8222-222222222222";
const id = "33333333-3333-4333-8333-333333333333";
const updatedAt = "2026-12-13T12:00:00.000Z";
const detailInput = { source: "example/skills", skillId: "tdd" };

function get(input: Record<string, unknown>) {
  return GET(new Request("https://example.test/api/skills", {
    headers: {
      "X-Collection-Query": encodeURIComponent(JSON.stringify({ expectedUserId: userId, ...input })),
    },
  }));
}

describe("GET /api/skills", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireUser.mockResolvedValue({ id: userId });
    mocks.consumeFetchQuota.mockResolvedValue(true);
  });

  it.each(["search", "detail", "save-state", "saved-detail"])(
    "rejects a mismatched account before handling %s",
    async (op) => {
      const response = await get({ op, expectedUserId: otherUserId, query: "tdd", id, ...detailInput });

      expect(response.status).toBe(401);
      expect(response.headers.get("Cache-Control")).toBe("private, no-store");
      await expect(response.json()).resolves.toMatchObject({ ok: false, code: "UNAUTHENTICATED" });
      expect(mocks.consumeFetchQuota).not.toHaveBeenCalled();
      expect(mocks.getBookmark).not.toHaveBeenCalled();
      expect(mocks.findBookmarkByExternalId).not.toHaveBeenCalled();
    },
  );

  it("looks up the local Markdown only for the authenticated user and skill kind", async () => {
    mocks.getBookmark.mockResolvedValue({ id, kind: "skill", meta: { skillMd: "# Saved", unrelated: true }, updatedAt });

    const response = await get({ op: "saved-detail", id, userId: otherUserId });

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    await expect(response.json()).resolves.toEqual({ ok: true, skillMd: "# Saved", updatedAt });
    expect(mocks.getBookmark).toHaveBeenCalledExactlyOnceWith(userId, "skill", id);
    expect(mocks.consumeFetchQuota).not.toHaveBeenCalled();
  });

  it.each([null, { id, kind: "site", meta: { skillMd: "# Private" }, updatedAt }])(
    "does not expose a missing or non-Skill bookmark",
    async (item) => {
      mocks.getBookmark.mockResolvedValueOnce(item);
      const response = await get({ op: "saved-detail", id });
      await expect(response.json()).resolves.toEqual({ ok: false, message: "条目不存在" });
    },
  );

  it("returns a discovery item's organizing fields without Markdown or quota use", async () => {
    const existing = { id, folderId: null, tags: ["开发"], note: "备注" };
    mocks.findBookmarkByExternalId.mockResolvedValue({ ...existing, meta: { skillMd: "# Saved" } });

    const response = await get({ op: "save-state", ...detailInput });

    await expect(response.json()).resolves.toEqual({ ok: true, existing });
    expect(mocks.findBookmarkByExternalId).toHaveBeenCalledExactlyOnceWith(userId, "skill", "example/skills/tdd");
    expect(mocks.consumeFetchQuota).not.toHaveBeenCalled();
  });

  it("validates the bookmark ID, upstream identifiers and search term before using quota", async () => {
    await expect((await get({ op: "saved-detail", id: "invalid" })).json())
      .resolves.toMatchObject({ ok: false });
    await expect((await get({ op: "detail", source: "https://example.test/private", skillId: ".." })).json())
      .resolves.toMatchObject({ ok: false });
    await expect((await get({ op: "search", query: " x " })).json())
      .resolves.toMatchObject({ ok: false });
    await expect((await get({ op: "search", query: "x".repeat(81) })).json())
      .resolves.toMatchObject({ ok: false, message: expect.stringContaining("80") });
    expect(mocks.getBookmark).not.toHaveBeenCalled();
    expect(mocks.consumeFetchQuota).not.toHaveBeenCalled();
    expect(mocks.fetchSkillDetail).not.toHaveBeenCalled();
    expect(mocks.searchSkills).not.toHaveBeenCalled();
  });

  it("charges the existing user quota for validated discovery operations", async () => {
    mocks.searchSkills.mockResolvedValue([]);
    mocks.fetchSkillDetail.mockResolvedValue({ skillMd: "# Remote" });

    await expect((await get({ op: "search", query: " tdd " })).json())
      .resolves.toEqual({ ok: true, results: [] });
    await expect((await get({ op: "detail", ...detailInput, force: true })).json())
      .resolves.toEqual({ ok: true, detail: { skillMd: "# Remote" } });
    expect(mocks.searchSkills).toHaveBeenCalledExactlyOnceWith("tdd");
    expect(mocks.fetchSkillDetail).toHaveBeenCalledExactlyOnceWith("example/skills", "tdd", { force: true });
    expect(mocks.consumeFetchQuota.mock.calls).toEqual([[userId], [userId]]);
  });

  it("stops discovery requests when the shared quota is exhausted", async () => {
    mocks.consumeFetchQuota.mockResolvedValue(false);

    await expect((await get({ op: "search", query: "tdd" })).json())
      .resolves.toEqual({ ok: false, message: quotaMessage });
    await expect((await get({ op: "detail", ...detailInput })).json())
      .resolves.toEqual({ ok: false, message: quotaMessage });
    expect(mocks.fetchSkillDetail).not.toHaveBeenCalled();
    expect(mocks.searchSkills).not.toHaveBeenCalled();
  });
});
