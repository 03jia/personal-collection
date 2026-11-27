import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  importBookmarksMock,
  requireUserMock,
  revalidatePathMock,
  consumeFetchQuotaMock,
} = vi.hoisted(() => ({
  importBookmarksMock: vi.fn(),
  requireUserMock: vi.fn(async () => ({ id: "user-1" })),
  revalidatePathMock: vi.fn(),
  consumeFetchQuotaMock: vi.fn(async () => true),
}));

vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));
vi.mock("@/server/auth/session", () => ({ requireUser: requireUserMock }));
vi.mock("@/server/auth/rate-limit", () => ({
  consumeFetchQuota: consumeFetchQuotaMock,
  FETCH_QUOTA_MESSAGE: "请求过于频繁，请稍后再试",
}));
vi.mock("@/server/db/bookmarks", () => ({
  createBookmark: vi.fn(),
  createFolder: vi.fn(),
  deleteBookmarks: vi.fn(),
  deleteFolder: vi.fn(),
  findBookmarkByUrl: vi.fn(),
  findExistingUrls: vi.fn(),
  folderBelongsTo: vi.fn(),
  importBookmarks: importBookmarksMock,
  moveBookmarks: vi.fn(),
  renameFolder: vi.fn(),
  updateBookmark: vi.fn(),
}));
vi.mock("./local-bookmarks", () => ({
  listLocalBookmarkSources: vi.fn(),
  readLocalBookmarks: vi.fn(),
}));
vi.mock("./preview", () => ({
  fetchSitePreview: vi.fn(),
  PreviewError: class PreviewError extends Error {},
}));

import { importBookmarksAction } from "./actions";

describe("importBookmarksAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("retries once when a concurrent root folder wins the unique index", async () => {
    importBookmarksMock
      .mockRejectedValueOnce(
        new Error('duplicate key value violates unique constraint "folders_user_root_name_unique"'),
      )
      .mockResolvedValueOnce({ created: 1, skipped: 0, foldersCreated: 1 });

    const result = await importBookmarksAction([
      { folderPath: ["AI"], title: "Example", url: "https://example.com" },
    ]);

    expect(result).toEqual({ ok: true, created: 1, skipped: 0, foldersCreated: 1 });
    expect(importBookmarksMock).toHaveBeenCalledTimes(2);
  });
});
