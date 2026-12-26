import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readBookmarks } from "@/features/collection/reads";
import { clearCollectionCache } from "@/features/collection/components/collection-cache";
import { UNFILED } from "@/features/collection/folders";
import type { Bookmark, Folder } from "@/server/db/bookmarks";
import { FolderWall, WALL_PREVIEW_CONCURRENCY } from "./folder-wall";

vi.mock("@/features/collection/reads", () => ({ readBookmarks: vi.fn() }));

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
  vi.mocked(readBookmarks).mockReset();
  vi.stubGlobal("IntersectionObserver", ImmediateObserver);
});

afterEach(() => vi.unstubAllGlobals());

describe("FolderWall", () => {
  it("draws one pocket per root folder plus unfiled, never nested folders", () => {
    vi.mocked(readBookmarks).mockReturnValue(new Promise(() => {}));
    render(<FolderWall userId="u1" folders={folders} unfiledCount={2} sort="recent" onOpen={vi.fn()} />);
    expect(screen.getByRole("button", { name: "打开文件夹 文件夹0，1 条" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "打开文件夹 未分类，2 条" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /子级/ })).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(6);
  });

  it("renders the server previews immediately without priming the first page", async () => {
    const user = userEvent.setup();
    const onBrowse = vi.fn();
    const onOpen = vi.fn();
    render(<FolderWall userId="u1" folders={folders} unfiledCount={2} sort="recent" onOpen={onOpen}
      initialPreviews={[bookmark("root", "f0"), bookmark("free", null)]} onBrowse={onBrowse} />);
    expect(screen.getByText("条目root")).toBeInTheDocument();
    expect(screen.getByText("条目free")).toBeInTheDocument();
    expect(onBrowse).not.toHaveBeenCalled();
    await user.tab();
    expect(onBrowse).toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "打开文件夹 未分类，2 条" }));
    expect(onOpen).toHaveBeenCalledWith(UNFILED);
    expect(readBookmarks).not.toHaveBeenCalled();
  });

  it("loads at most three previews at a time and fills pockets as they arrive", async () => {
    const pending: ((value: unknown) => void)[] = [];
    vi.mocked(readBookmarks).mockImplementation(
      (input) => new Promise((resolve) => {
        const folderId = (input as { folderIds: string[] | null }).folderIds?.[0] ?? null;
        pending.push(() => resolve({ ok: true, items: [bookmark(folderId ?? "u", folderId)], total: 1 }));
      }) as never,
    );
    render(<FolderWall userId="u1" folders={folders} unfiledCount={2} sort="recent" onOpen={vi.fn()} />);
    await waitFor(() => expect(readBookmarks).toHaveBeenCalledTimes(WALL_PREVIEW_CONCURRENCY));
    pending[0](undefined);
    await waitFor(() => expect(readBookmarks).toHaveBeenCalledTimes(WALL_PREVIEW_CONCURRENCY + 1));
    expect(await screen.findByText("条目f0")).toBeInTheDocument();
    expect(readBookmarks).toHaveBeenCalledWith(
      expect.objectContaining({ expectedUserId: "u1", folderIds: ["f0"], q: "", tag: null, page: 1 }),
    );
  });

  it("skips empty folders and shows their subfolders as cards", () => {
    vi.mocked(readBookmarks).mockReturnValue(new Promise(() => {}));
    const list: Folder[] = [
      { id: "empty", name: "空的", parentId: null, position: 0, count: 0 },
      { id: "sub", name: "子文件夹甲", parentId: "empty", position: 0, count: 0 },
    ];
    render(<FolderWall userId="u1" folders={list} unfiledCount={0} sort="recent" onOpen={vi.fn()} />);
    expect(readBookmarks).not.toHaveBeenCalled();
    expect(screen.getByText("子文件夹甲")).toBeInTheDocument();
    expect(screen.getByText("空文件夹")).toBeInTheDocument();
  });

  it("opens a folder or the unfiled view on click", async () => {
    vi.mocked(readBookmarks).mockReturnValue(new Promise(() => {}));
    const onOpen = vi.fn();
    const user = userEvent.setup();
    render(<FolderWall userId="u1" folders={folders} unfiledCount={2} sort="recent" onOpen={onOpen} />);
    await user.click(screen.getByRole("button", { name: "打开文件夹 文件夹2，3 条" }));
    expect(onOpen).toHaveBeenLastCalledWith("f2");
    await user.click(screen.getByRole("button", { name: "打开文件夹 未分类，2 条" }));
    expect(onOpen).toHaveBeenLastCalledWith(UNFILED);
  });
});

it("stops the pending preview queue on unmount", async () => {
  const page = Promise.withResolvers<Awaited<ReturnType<typeof readBookmarks>>>();
  vi.mocked(readBookmarks).mockReturnValue(page.promise);
  const view = render(<FolderWall userId="u1" folders={folders} unfiledCount={2} sort="recent" onOpen={vi.fn()} />);
  expect(readBookmarks).toHaveBeenCalledTimes(WALL_PREVIEW_CONCURRENCY);
  view.unmount();
  page.resolve({ ok: true, items: [], total: 0, page: 1, pageSize: 15 });
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(readBookmarks).toHaveBeenCalledTimes(WALL_PREVIEW_CONCURRENCY);
});
