import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Folder } from "@/server/db/bookmarks";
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
    const options: Options = { kind: "site", folders };
    expect(options.kind).toBe("site");
  });

  it("clears the collection cache after deleting bookmarks", async () => {
    mocks.deleteBookmarksAction.mockResolvedValue({ ok: true });
    setCollectionCache("cache-key", { items: [], total: 0, pages: 1 });

    const { result } = renderHook(() =>
      useBookmarkSelection({ kind: "site", folders, onChanged: mocks.onChanged }),
    );

    await act(async () => {
      await result.current.handleDelete(["b1"]);
    });

    expect(mocks.deleteBookmarksAction).toHaveBeenCalledWith("site", ["b1"]);
    expect(getCollectionCache("cache-key")).toBeUndefined();
    expect(mocks.onChanged).toHaveBeenCalledTimes(1);
  });

  it("clears the collection cache after moving bookmarks", async () => {
    mocks.moveBookmarksAction.mockResolvedValue({ ok: true, moved: 1 });
    setCollectionCache("cache-key", { items: [], total: 0, pages: 1 });

    const { result } = renderHook(() =>
      useBookmarkSelection({ kind: "site", folders, onChanged: mocks.onChanged }),
    );

    act(() => {
      result.current.setSelected(new Set(["b1"]));
    });
    await act(async () => {
      await result.current.handleMove("f1");
    });

    expect(mocks.moveBookmarksAction).toHaveBeenCalledWith("site", ["b1"], "f1");
    expect(getCollectionCache("cache-key")).toBeUndefined();
    expect(mocks.onChanged).toHaveBeenCalledTimes(1);
  });
});
