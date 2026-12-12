import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listBookmarksAction } from "@/features/collection/actions";
import { clearCollectionCache } from "@/features/collection/components/collection-cache";
import { UNFILED } from "@/features/collection/folders";
import type { Bookmark, Folder } from "@/server/db/bookmarks";
import { FolderWall, WALL_PREVIEW_CONCURRENCY } from "./folder-wall";

vi.mock("@/features/collection/actions", () => ({ listBookmarksAction: vi.fn() }));

function bookmark(id: string, folderId: string | null): Bookmark {
  return {
    id, kind: "site", externalId: null, folderId, url: `https://example.com/${id}`, title: `条目${id}`,
    summary: null, note: null, tags: [], siteName: "Example", faviconUrl: null, coverUrl: null, meta: {},
    createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z",
  };
}

const roots: Folder[] = Array.from({ length: 5 }, (_, i) => ({
  id: `f${i}`, name: `文件夹${i}`, parentId: null, position: i, count: i + 1,
}));
const folders: Folder[] = [...roots, { id: "child", name: "子级", parentId: "f0", position: 0, count: 1 }];

class ImmediateObserver {
  constructor(private readonly callback: IntersectionObserverCallback) {}
  observe(target: Element) {
    this.callback([{ isIntersecting: true, target } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  }
  disconnect() {}
  unobserve() {}
  takeRecords() { return []; }
}

beforeEach(() => {
  clearCollectionCache();
  vi.mocked(listBookmarksAction).mockReset();
  vi.stubGlobal("IntersectionObserver", ImmediateObserver);
});

afterEach(() => vi.unstubAllGlobals());

describe("FolderWall", () => {
  it("draws one pocket per root folder plus unfiled, never nested folders", () => {
    vi.mocked(listBookmarksAction).mockReturnValue(new Promise(() => {}));
    render(<FolderWall userId="u1" folders={folders} unfiledCount={2} sort="recent" onOpen={vi.fn()} />);
    expect(screen.getByRole("button", { name: "打开文件夹 文件夹0，1 条" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "打开文件夹 未分类，2 条" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /子级/ })).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(6);
  });

  it("loads at most three previews at a time and fills pockets as they arrive", async () => {
    const pending: ((value: unknown) => void)[] = [];
    vi.mocked(listBookmarksAction).mockImplementation(
      (input) => new Promise((resolve) => {
        const folderId = (input as { folderIds: string[] | null }).folderIds?.[0] ?? null;
        pending.push(() => resolve({ ok: true, items: [bookmark(folderId ?? "u", folderId)], total: 1 }));
      }) as never,
    );
    render(<FolderWall userId="u1" folders={folders} unfiledCount={2} sort="recent" onOpen={vi.fn()} />);
    await waitFor(() => expect(listBookmarksAction).toHaveBeenCalledTimes(WALL_PREVIEW_CONCURRENCY));
    pending[0](undefined);
    await waitFor(() => expect(listBookmarksAction).toHaveBeenCalledTimes(WALL_PREVIEW_CONCURRENCY + 1));
    expect(await screen.findByText("条目f0")).toBeInTheDocument();
    expect(listBookmarksAction).toHaveBeenCalledWith(
      expect.objectContaining({ expectedUserId: "u1", folderIds: ["f0"], q: "", tag: null, page: 1 }),
    );
  });

  it("skips empty folders and shows their subfolders as cards", () => {
    vi.mocked(listBookmarksAction).mockReturnValue(new Promise(() => {}));
    const list: Folder[] = [
      { id: "empty", name: "空的", parentId: null, position: 0, count: 0 },
      { id: "sub", name: "子文件夹甲", parentId: "empty", position: 0, count: 0 },
    ];
    render(<FolderWall userId="u1" folders={list} unfiledCount={0} sort="recent" onOpen={vi.fn()} />);
    expect(listBookmarksAction).not.toHaveBeenCalled();
    expect(screen.getByText("子文件夹甲")).toBeInTheDocument();
    expect(screen.getByText("空文件夹")).toBeInTheDocument();
  });

  it("opens a folder or the unfiled view on click", async () => {
    vi.mocked(listBookmarksAction).mockReturnValue(new Promise(() => {}));
    const onOpen = vi.fn();
    const user = userEvent.setup();
    render(<FolderWall userId="u1" folders={folders} unfiledCount={2} sort="recent" onOpen={onOpen} />);
    await user.click(screen.getByRole("button", { name: "打开文件夹 文件夹2，3 条" }));
    expect(onOpen).toHaveBeenLastCalledWith("f2");
    await user.click(screen.getByRole("button", { name: "打开文件夹 未分类，2 条" }));
    expect(onOpen).toHaveBeenLastCalledWith(UNFILED);
  });
});
