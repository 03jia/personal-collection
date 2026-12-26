import { beforeEach, describe, expect, it, vi } from "vitest";
import { deleteBookmarks, moveBookmarks } from "@/server/db/bookmarks";
import { createFolder } from "@/server/db/folders";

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
  renameFolder: vi.fn(),
  deleteFolder: vi.fn(),
}));
import {
  createBookmarkAction, updateBookmarkAction, importBookmarksAction, deleteBookmarksAction,
  moveBookmarksAction, createFolderAction, renameFolderAction, deleteFolderAction,
} from "./actions";

beforeEach(() => vi.clearAllMocks());

const id = "22222222-2222-4222-8222-222222222222";

it.each([["site", "/sites"], ["skill", "/ai/skills"], ["prompt", "/ai/prompts"], ["term", "/ai/terms"]] as const)("limits shared writes to %s", async (kind, path) => {
  for (const write of [
    () => deleteBookmarksAction(kind, [id]),
    () => moveBookmarksAction(kind, [id], null),
    () => createFolderAction(kind, "新建", null),
  ]) {
    revalidatePathMock.mockClear();
    expect(await write()).toMatchObject({ ok: true });
    expect(revalidatePathMock).toHaveBeenCalledExactlyOnceWith(path);
  }
  expect(deleteBookmarks).toHaveBeenCalledExactlyOnceWith("user-1", kind, [id]);
  expect(moveBookmarks).toHaveBeenCalledExactlyOnceWith("user-1", kind, [id], null);
  expect(createFolder).toHaveBeenCalledExactlyOnceWith("user-1", kind, "新建", null);
});

it("refreshes all paths for folder operations without a kind", async () => {
  for (const write of [() => renameFolderAction(id, "改名"), () => deleteFolderAction(id)]) {
    revalidatePathMock.mockClear();
    expect(await write()).toEqual({ ok: true });
    expect(revalidatePathMock.mock.calls).toEqual([["/sites"], ["/ai/skills"], ["/ai/prompts"], ["/ai/terms"]]);
  }
});

it("returns only list fields on create and update", async () => {
  const input = { url: "https://example.com", title: "Example" };
  const bookmark = { id: "b", meta: { partial: true } };
  expect(await createBookmarkAction(input)).toEqual({ ok: true, id: "b", bookmark });
  expect(revalidatePathMock).toHaveBeenCalledExactlyOnceWith("/sites");
  revalidatePathMock.mockClear();
  expect(await updateBookmarkAction(id, input)).toEqual({ ok: true, bookmark });
  expect(revalidatePathMock).toHaveBeenCalledExactlyOnceWith("/sites");
});

describe("importBookmarksAction", () => {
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
    expect(revalidatePathMock).toHaveBeenCalledExactlyOnceWith("/sites");
  });
});

it("blocks demo accounts from site writes with a friendly read-only message", async () => {
  requireUserMock.mockResolvedValueOnce({ id: "demo-1", email: "demo@example.com", isDemo: true });
  const result = await createFolderAction("site", "新文件夹", null);
  expect(result).toEqual({
    ok: false,
    code: "DEMO_READ_ONLY",
    message: "演示模式仅支持浏览，无法保存修改",
  });
  expect(createFolder).not.toHaveBeenCalled();
});
