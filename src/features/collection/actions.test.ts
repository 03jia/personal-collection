import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  listBookmarks: vi.fn(),
  countBookmarks: vi.fn(),
  listBookmarkIds: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/auth/session", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/server/db/bookmarks", () => ({
  listBookmarks: mocks.listBookmarks,
  countBookmarks: mocks.countBookmarks,
  listBookmarkIds: mocks.listBookmarkIds,
}));
vi.mock("@/server/db/tags", () => ({ renameTag: vi.fn(), deleteTag: vi.fn() }));

import { listBookmarkIdsAction, listBookmarksAction } from "./actions";

const userId = "11111111-1111-4111-8111-111111111111";
const query = { kind: "site", folderIds: null, unfiled: false, tag: null, q: "", sort: "recent" };

describe("collection query account binding", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireUser.mockResolvedValue({ id: userId });
    mocks.listBookmarks.mockResolvedValue([]);
    mocks.countBookmarks.mockResolvedValue(0);
    mocks.listBookmarkIds.mockResolvedValue([]);
  });

  it.each(["site", "skill"])("uses only the authenticated owner for %s list and ID queries", async (kind) => {
    const input = { ...query, kind, expectedUserId: userId, userId: "forged" };
    await expect(listBookmarksAction({ ...input, page: 1 })).resolves.toMatchObject({ ok: true });
    await expect(listBookmarkIdsAction(input)).resolves.toMatchObject({ ok: true });
    expect(mocks.listBookmarks).toHaveBeenCalledWith({ ...query, kind, userId, page: 1, pageSize: 15, limit: 15, offset: 0 });
    expect(mocks.listBookmarkIds).toHaveBeenCalledWith({ ...query, kind, userId }, 5001);
  });

  it("rejects requests from a stale view after the session account changes", async () => {
    const input = { ...query, expectedUserId: "22222222-2222-4222-8222-222222222222" };
    await expect(listBookmarksAction({ ...input, page: 1 })).resolves.toMatchObject({ ok: false, code: "UNAUTHENTICATED" });
    await expect(listBookmarkIdsAction(input)).resolves.toMatchObject({ ok: false, code: "UNAUTHENTICATED" });
    expect(mocks.listBookmarks).not.toHaveBeenCalled();
    expect(mocks.countBookmarks).not.toHaveBeenCalled();
    expect(mocks.listBookmarkIds).not.toHaveBeenCalled();
  });

  it("rejects a missing account binding before querying", async () => {
    await expect(listBookmarksAction({ ...query, page: 1 })).resolves.toMatchObject({ ok: false });
    await expect(listBookmarkIdsAction(query)).resolves.toMatchObject({ ok: false });
    expect(mocks.listBookmarks).not.toHaveBeenCalled();
    expect(mocks.listBookmarkIds).not.toHaveBeenCalled();
  });
});
