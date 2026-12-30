import { beforeEach, describe, expect, it, vi } from "vitest";
import { deleteBookmarks, moveBookmarks, updateBookmark } from "@/server/db/bookmarks";
import { createFolder, deleteFolder, renameFolder } from "@/server/db/folders";

const {
  importBookmarksMock,
  requireUserMock,
  revalidatePathMock,
} = vi.hoisted(() => ({
  importBookmarksMock: vi.fn(),
  requireUserMock: vi.fn(
    async (): Promise<{ id: string; email?: string; isDemo?: boolean }> => ({ id: "user-1" }),
  ),
  revalidatePathMock: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));
vi.mock("@/server/auth/session", async () => {
  const { assertWritableUser } = await import("@/server/auth/demo");
  return {
    requireUser: requireUserMock,
    requireWritableUser: async () => assertWritableUser(await requireUserMock()),
  };
});
vi.mock("@/server/db/bookmarks", async (importOriginal) => ({
  listBookmarkProjection: (await importOriginal<typeof import("@/server/db/bookmarks")>()).listBookmarkProjection,
  createBookmark: vi.fn(async () => ({ id: "b", userId: "owner", meta: { skillMd: "private", partial: true } })),
  deleteBookmarks: vi.fn(),
  findBookmarkByUrl: vi.fn(),
  importBookmarks: importBookmarksMock,
  moveBookmarks: vi.fn(),
  updateBookmark: vi.fn(async () => ({ id: "b", userId: "owner", meta: { skillMd: "private", partial: true } })),
}));
vi.mock("@/server/db/folders", () => ({
  createFolder: vi.fn(async () => "folder"),
  renameFolder: vi.fn(async () => true),
  deleteFolder: vi.fn(async () => true),
}));
import {
  createBookmarkAction, updateBookmarkAction, importBookmarksAction, deleteBookmarksAction,
  moveBookmarksAction, createFolderAction, renameFolderAction, deleteFolderAction,
} from "./actions";

beforeEach(() => vi.clearAllMocks());

const id = "22222222-2222-4222-8222-222222222222";

it.each([["site", "/sites"], ["skill", "/ai/skills"], ["prompt", "/ai/prompts"], ["term", "/ai/terms"]] as const)("limits shared writes to %s", async (kind, path) => {
  for (const write of [
    () => deleteBookmarksAction("user-1", kind, [id]),
    () => moveBookmarksAction("user-1", kind, [id], null),
    () => createFolderAction("user-1", kind, "新建", null),
    () => renameFolderAction("user-1", kind, id, "新建", "改名"),
    () => deleteFolderAction("user-1", kind, id, "改名"),
  ]) {
    revalidatePathMock.mockClear();
    expect(await write()).toMatchObject({ ok: true });
    expect(revalidatePathMock).toHaveBeenCalledExactlyOnceWith(path);
  }
  expect(deleteBookmarks).toHaveBeenCalledExactlyOnceWith("user-1", kind, [id]);
  expect(moveBookmarks).toHaveBeenCalledExactlyOnceWith("user-1", kind, [id], null);
  expect(createFolder).toHaveBeenCalledExactlyOnceWith("user-1", kind, "新建", null);
  expect(renameFolder).toHaveBeenCalledExactlyOnceWith("user-1", kind, id, "新建", "改名");
  expect(deleteFolder).toHaveBeenCalledExactlyOnceWith("user-1", kind, id, "改名");
});

it("does not report stale folder changes as successful or revalidate unrelated lists", async () => {
  vi.mocked(renameFolder).mockResolvedValueOnce(false);
  vi.mocked(deleteFolder).mockResolvedValueOnce(false);
  for (const write of [
    () => renameFolderAction("user-1", "site", id, "之前", "改名"),
    () => deleteFolderAction("user-1", "site", id, "之前"),
  ]) {
    expect(await write()).toMatchObject({ ok: false, message: expect.stringContaining("刷新") });
  }
  expect(revalidatePathMock).not.toHaveBeenCalled();
});

it("explains duplicate folder names even when Drizzle wraps the database error", async () => {
  vi.mocked(renameFolder).mockRejectedValueOnce(new Error("query", {
    cause: { code: "23505", constraint: "folders_user_root_name_unique" },
  }));
  expect(await renameFolderAction("user-1", "site", id, "之前", "重复"))
    .toMatchObject({ ok: false, code: "FOLDER_NAME_TAKEN" });
});

it("returns only list fields on create and update", async () => {
  const input = { url: "https://example.com", title: "Example" };
  const bookmark = { id: "b", meta: { partial: true } };
  expect(await createBookmarkAction("user-1", input)).toEqual({ ok: true, id: "b", bookmark });
  expect(revalidatePathMock).toHaveBeenCalledExactlyOnceWith("/sites");
  revalidatePathMock.mockClear();
  expect(await updateBookmarkAction("user-1", id, input)).toEqual({ ok: true, bookmark });
  expect(revalidatePathMock).toHaveBeenCalledExactlyOnceWith("/sites");
});

it("keeps the previously read site fields for a conditional update", async () => {
  const original = { title: "原题", summary: "之前", note: null, tags: ["读书"], folderId: null };
  vi.mocked(updateBookmark).mockResolvedValueOnce(null);
  const result = await updateBookmarkAction("user-1", id, { url: "https://example.com", title: "新题", original });
  expect(updateBookmark).toHaveBeenCalledWith("user-1", "site", id, expect.objectContaining({ original }));
  expect(result).toMatchObject({ ok: false, message: expect.stringContaining("其他") });
});

describe("importBookmarksAction", () => {
  it("retries once when a concurrent root folder wins the unique index", async () => {
    importBookmarksMock
      .mockRejectedValueOnce(
        new Error('duplicate key value violates unique constraint "folders_user_root_name_unique"'),
      )
      .mockResolvedValueOnce({ created: 1, skipped: 0, foldersCreated: 1 });

    const result = await importBookmarksAction("user-1", [
      { folderPath: ["AI"], title: "Example", url: "https://example.com" },
    ]);

    expect(result).toEqual({ ok: true, created: 1, skipped: 0, foldersCreated: 1 });
    expect(importBookmarksMock).toHaveBeenCalledTimes(2);
    expect(revalidatePathMock).toHaveBeenCalledExactlyOnceWith("/sites");
  });
});

it("blocks demo accounts from site writes with a friendly read-only message", async () => {
  requireUserMock.mockResolvedValueOnce({ id: "demo-1", email: "demo@example.com", isDemo: true });
  const result = await createFolderAction("user-1", "site", "新文件夹", null);
  expect(result).toEqual({
    ok: false,
    code: "DEMO_READ_ONLY",
    message: "演示模式仅支持浏览，无法保存修改",
  });
  expect(createFolder).not.toHaveBeenCalled();
});
