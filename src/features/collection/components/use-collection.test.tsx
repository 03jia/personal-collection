import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Bookmark, Folder } from "@/server/db/bookmarks";
import { useCollectionDataset } from "./use-collection-dataset";
import { readBookmarks, readCollectionDataset } from "../reads";
import { useBookmarkSelection } from "./use-collection";
import {
  clearCollectionCache,
  getCollectionCache,
  setCollectionCache,
} from "./collection-cache";

const mocks = vi.hoisted(() => ({
  deleteBookmarksAction: vi.fn(),
  moveBookmarksAction: vi.fn(),
  onChanged: vi.fn(),
}));

vi.mock("@/features/sites/actions", () => ({
  deleteBookmarksAction: mocks.deleteBookmarksAction,
  moveBookmarksAction: mocks.moveBookmarksAction,
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

const folders: Folder[] = [
  { id: "f1", name: "设计", parentId: null, position: 0, count: 1 },
];

describe("useBookmarkSelection cache invalidation", () => {
  beforeEach(() => {
    clearCollectionCache();
    vi.clearAllMocks();
  });

  it("requires an onChanged callback", () => {
    type Options = Parameters<typeof useBookmarkSelection>[0];
    // @ts-expect-error onChanged 必填：写入后由调用方刷新列表
    const options: Options = { kind: "site", userId: "owner", folders };
    expect(options.kind).toBe("site");
  });

  it("clears the collection cache after deleting bookmarks", async () => {
    mocks.deleteBookmarksAction.mockResolvedValue({ ok: true });
    setCollectionCache("cache-key", { items: [], total: 0, pages: 1 });

    const { result } = renderHook(() =>
      useBookmarkSelection({ kind: "site", userId: "owner", folders, onChanged: mocks.onChanged }),
    );

    await act(async () => {
      await result.current.handleDelete(["b1"]);
    });

    expect(mocks.deleteBookmarksAction).toHaveBeenCalledWith("owner", "site", ["b1"]);
    expect(getCollectionCache("cache-key")).toBeUndefined();
    expect(mocks.onChanged).toHaveBeenCalledTimes(1);
  });

  it("clears the collection cache after moving bookmarks", async () => {
    mocks.moveBookmarksAction.mockResolvedValue({ ok: true, moved: 1 });
    setCollectionCache("cache-key", { items: [], total: 0, pages: 1 });

    const { result } = renderHook(() =>
      useBookmarkSelection({ kind: "site", userId: "owner", folders, onChanged: mocks.onChanged }),
    );

    act(() => {
      result.current.setSelected(new Set(["b1"]));
    });
    await act(async () => {
      await result.current.handleMove("f1");
    });

    expect(mocks.moveBookmarksAction).toHaveBeenCalledWith("owner", "site", ["b1"], "f1");
    expect(getCollectionCache("cache-key")).toBeUndefined();
    expect(mocks.onChanged).toHaveBeenCalledTimes(1);
  });
});


vi.mock("../reads", () => ({ readBookmarks: vi.fn(), readCollectionDataset: vi.fn() }));

function localSelection() {
  clearCollectionCache();
  vi.clearAllMocks();
  const seed = { userId: "a", initialDataset: [], initialFetchedAt: Date.now(), folders };
  return renderHook(() => {
    const data = useCollectionDataset(seed, "site");
    const selection = useBookmarkSelection({ kind: "site", userId: "a", sort: "title", folders, patch: data.patch, onChanged: mocks.onChanged });
    return { ...data, ...selection };
  }).result;
}

const row = { id: "b", tags: ["旧"], createdAt: new Date().toISOString(), folderId: null } as Bookmark;

it("upserts, moves and removes in memory with immediate counts and no reads", async () => {
  const result = localSelection();
  act(() => { result.current.saved(row); });
  expect(result.current.fresh?.unfiledCount).toBe(1);
  act(() => {
    result.current.saved({ ...row, tags: ["新"] });
    result.current.setSelected(new Set(["b"]));
  });
  expect(result.current.fresh?.tags).toEqual([{ name: "新", count: 1 }]);
  mocks.moveBookmarksAction.mockResolvedValue({ ok: true, moved: 1 });
  await act(() => result.current.handleMove("f1"));
  expect(result.current.fresh).toMatchObject({ folders: [{ count: 1 }], unfiledCount: 0, stats: { total: 1 } });
  mocks.deleteBookmarksAction.mockResolvedValue({ ok: true });
  await act(() => result.current.handleDelete(["b"]));
  expect(result.current.fresh).toMatchObject({ folders: [{ count: 0 }], items: [], tags: [], stats: { total: 0 } });
  for (const read of [readBookmarks, readCollectionDataset, mocks.onChanged]) expect(read).not.toHaveBeenCalled();
});

it("rolls back failed first chunks and refreshes once after partial deletion", async () => {
  const result = localSelection();
  act(() => {
    result.current.saved(row);
    result.current.setSelected(new Set(["b"]));
  });
  mocks.moveBookmarksAction.mockRejectedValueOnce(new Error("offline"));
  await act(() => result.current.handleMove("f1"));
  expect(result.current.dataset).toEqual([row]);
  mocks.deleteBookmarksAction.mockResolvedValue({ ok: false, message: "failed" });
  await act(() => result.current.handleDelete(["b"]));
  expect(result.current.dataset).toEqual([row]);
  expect(mocks.onChanged).not.toHaveBeenCalled();
  mocks.deleteBookmarksAction.mockResolvedValueOnce({ ok: true });
  await act(() => result.current.handleDelete(["b", ...Array.from({ length: 500 }, (_, i) => String(i))]));
  expect(mocks.onChanged).toHaveBeenCalledTimes(1);
});

it("preserves title order on edits and rechecks the database collation after a rename", () => {
  const result = localSelection();
  const a = { ...row, id: "a", title: "A" };
  const b = { ...row, id: "b", title: "B" };
  act(() => { result.current.saved(a); result.current.saved(b); });
  mocks.onChanged.mockClear();
  act(() => { result.current.saved({ ...b, note: "更新备注" }); });
  expect(result.current.dataset?.map(item => item.title)).toEqual(["A", "B"]);
  expect(mocks.onChanged).not.toHaveBeenCalled();
  act(() => { result.current.saved({ ...a, title: "Z" }); });
  expect(result.current.dataset?.map(item => item.title)).toEqual(["B", "Z"]);
  expect(mocks.onChanged).toHaveBeenCalledTimes(1);
});
