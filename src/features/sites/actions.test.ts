import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  importBookmarksMock,
  requireUserMock,
  revalidatePathMock,
} = vi.hoisted(() => ({
  importBookmarksMock: vi.fn(),
  requireUserMock: vi.fn(async () => ({ id: "user-1" })),
  revalidatePathMock: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));
vi.mock("@/server/auth/session", () => ({ requireUser: requireUserMock }));
vi.mock("@/server/db/bookmarks", async (importOriginal) => ({
  listBookmarkProjection: (await importOriginal<typeof import("@/server/db/bookmarks")>()).listBookmarkProjection,
  createBookmark: vi.fn(async () => ({ id: "b", userId: "owner", meta: { skillMd: "private", partial: true } })),
  createFolder: vi.fn(),
  deleteBookmarks: vi.fn(),
  deleteFolder: vi.fn(),
  findBookmarkByUrl: vi.fn(),
  folderBelongsTo: vi.fn(),
  importBookmarks: importBookmarksMock,
  moveBookmarks: vi.fn(),
  renameFolder: vi.fn(),
  updateBookmark: vi.fn(async () => ({ id: "b", userId: "owner", meta: { skillMd: "private", partial: true } })),
}));
import { createBookmarkAction, updateBookmarkAction, importBookmarksAction } from "./actions";

it("returns only list fields on create and update", async () => {
  const input = { url: "https://example.com", title: "Example" };
  const bookmark = { id: "b", meta: { partial: true } };
  expect(await createBookmarkAction(input)).toEqual({ ok: true, id: "b", bookmark });
  expect(await updateBookmarkAction("22222222-2222-4222-8222-222222222222", input)).toEqual({ ok: true, bookmark });
});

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
