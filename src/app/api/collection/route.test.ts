import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readBookmarkIds } from "@/features/collection/reads";
import { COLLECTION_MEMORY_LIMIT } from "@/lib/kinds";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  listExternalIds: vi.fn(),
  countPartialBookmarks: vi.fn(),
  listBookmarks: vi.fn(),
  countBookmarks: vi.fn(),
  listBookmarkIds: vi.fn(),
  listCollectionDataset: vi.fn(),
  getCollectionOverview: vi.fn(),
  listTags: vi.fn(),
}));

vi.mock("@/server/auth/session", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/server/db/bookmarks", () => ({
  listExternalIds: mocks.listExternalIds,
  countPartialBookmarks: mocks.countPartialBookmarks,
  listBookmarks: mocks.listBookmarks,
  countBookmarks: mocks.countBookmarks,
  listBookmarkIds: mocks.listBookmarkIds,
  listCollectionDataset: mocks.listCollectionDataset,
}));
vi.mock("@/server/db/folders", () => ({ getCollectionOverview: mocks.getCollectionOverview }));
vi.mock("@/server/db/tags", () => ({ listTags: mocks.listTags }));

import { GET } from "./route";

const userId = "11111111-1111-4111-8111-111111111111";
const staleUserId = "22222222-2222-4222-8222-222222222222";
const query = { kind: "site", folderIds: null, unfiled: false, tag: null, q: "", sort: "recent" } as const;
const origin = "https://example.test";
const route = origin + "/api/collection";
const overview = { folders: [], unfiledCount: 1, stats: { total: 1, thisWeek: 0 } };

function get(body: unknown) {
  return GET(new Request(route, {
    headers: { "X-Collection-Query": encodeURIComponent(JSON.stringify(body)) },
  }));
}

describe("collection query account binding", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireUser.mockResolvedValue({ id: userId });
    mocks.listBookmarks.mockResolvedValue([]);
    mocks.countBookmarks.mockResolvedValue(0);
    mocks.listBookmarkIds.mockResolvedValue([]);
    mocks.listCollectionDataset.mockResolvedValue([]);
    mocks.getCollectionOverview.mockResolvedValue(overview);
    mocks.listTags.mockResolvedValue([]);
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each(["site", "skill", "prompt"])("uses only the authenticated owner for %s list and ID queries", async (kind) => {
    const input = { ...query, kind, expectedUserId: userId, userId: "forged" };
    const page = await get({ ...input, mode: "page", page: 2 });
    expect(page.status).toBe(200);
    expect(page.headers.get("Cache-Control")).toBe("private, no-store");
    await expect(page.json()).resolves.toEqual({ ok: true, items: [], total: 0, page: 2, pageSize: 15 });
    const ids = await get({ ...input, mode: "ids" });
    await expect(ids.json()).resolves.toEqual({ ok: true, ids: [], truncated: false });
    expect(mocks.listBookmarks).toHaveBeenCalledWith({ ...query, kind, userId, limit: 15, offset: 15 });
    expect(mocks.countBookmarks).toHaveBeenCalledWith({ ...query, kind, userId });
    expect(mocks.listBookmarkIds).toHaveBeenCalledWith({ ...query, kind, userId }, 5001);
  });

  it.each(["page", "ids", "dataset"])("rejects a stale account before the %s query", async (mode) => {
    const response = await get({ ...query, mode, page: 1, expectedUserId: staleUserId });
    expect(response.status).toBe(401);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    await expect(response.json()).resolves.toMatchObject({ ok: false, code: "UNAUTHENTICATED" });
    expect(mocks.listBookmarks).not.toHaveBeenCalled();
    expect(mocks.countBookmarks).not.toHaveBeenCalled();
    expect(mocks.listBookmarkIds).not.toHaveBeenCalled();
    expect(mocks.getCollectionOverview).not.toHaveBeenCalled();
  });

  it("rejects a missing account binding before querying", async () => {
    const response = await get({ ...query, mode: "page", page: 1 });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ ok: false, message: "筛选条件不正确" });
    expect(mocks.listBookmarks).not.toHaveBeenCalled();
  });

  it("maps expired authentication to 401", async () => {
    mocks.requireUser.mockRejectedValueOnce(new Error("UNAUTHENTICATED"));
    const response = await get({ mode: "dataset", kind: "site", expectedUserId: userId });
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({ ok: false, code: "UNAUTHENTICATED" });
    expect(mocks.getCollectionOverview).not.toHaveBeenCalled();
  });

  it.each(["skill", "prompt"])("returns the %s dataset with fresh overview and tags for the authenticated account", async (kind) => {
    const tags = [{ name: "设计", count: 1 }];
    mocks.listTags.mockResolvedValueOnce(tags);
    const response = await get({ mode: "dataset", kind, expectedUserId: userId, userId: "forged" });
    await expect(response.json()).resolves.toEqual({ ok: true, items: [], ...overview, tags, fetchedAt: expect.any(Number) });
    expect(mocks.getCollectionOverview).toHaveBeenCalledExactlyOnceWith(userId, kind);
    expect(mocks.listTags).toHaveBeenCalledExactlyOnceWith(userId, kind);
    expect(mocks.listCollectionDataset).toHaveBeenCalledExactlyOnceWith(userId, kind);
  });

  it("reports overflow without attempting the full list if overview already exceeds the limit", async () => {
    mocks.getCollectionOverview.mockResolvedValueOnce({ ...overview, stats: { total: COLLECTION_MEMORY_LIMIT + 1 } });
    const response = await get({ mode: "dataset", kind: "site", expectedUserId: userId });
    await expect(response.json()).resolves.toMatchObject({ ok: true, items: null });
    expect(mocks.listCollectionDataset).not.toHaveBeenCalled();
  });

  it("restores paged Skills metadata when the bounded query detects overflow", async () => {
    mocks.listCollectionDataset.mockResolvedValueOnce(null);
    mocks.listExternalIds.mockResolvedValueOnce(["org/repo/skill"]);
    mocks.countPartialBookmarks.mockResolvedValueOnce(5);
    const response = await get({ mode: "dataset", kind: "skill", expectedUserId: userId });
    await expect(response.json()).resolves.toMatchObject({
      ok: true, items: null, savedExternalIds: ["org/repo/skill"], partialCount: 5,
    });
    expect(mocks.listExternalIds).toHaveBeenCalledWith(userId, "skill");
    expect(mocks.countPartialBookmarks).toHaveBeenCalledWith(userId, "skill");
  });

  it("round trips 500 folder IDs and a Chinese keyword in the GET header", async () => {
    const folderIds = Array.from({ length: 500 }, (_, index) => `33333333-3333-4333-8333-${index.toString(16).padStart(12, "0")}`);
    const q = "网页收藏".repeat(30);
    const transport = vi.fn((path: string, init: RequestInit) => GET(new Request(new URL(path, origin), init)));
    vi.stubGlobal("fetch", transport);
    await expect(readBookmarkIds({ ...query, q, folderIds, expectedUserId: userId })).resolves.toEqual({
      ok: true, ids: [], truncated: false,
    });
    expect(transport.mock.calls[0][0]).toBe("/api/collection");
    expect(new Headers(transport.mock.calls[0][1].headers).get("X-Collection-Query")!.length).toBeLessThan(16_000);
    expect(mocks.listBookmarkIds).toHaveBeenCalledWith({ ...query, q, folderIds, userId }, 5001);
  });

  it("validates compact folder IDs before querying", async () => {
    const response = await get({ ...query, mode: "ids", expectedUserId: userId, folderIds: "malformed" });
    expect(response.status).toBe(400);
    expect(mocks.listBookmarkIds).not.toHaveBeenCalled();
  });
});
