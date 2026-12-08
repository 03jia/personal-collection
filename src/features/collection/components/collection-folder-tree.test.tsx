import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { collectionCacheKey, toCollectionQuery } from "@/features/collection/url-state";
import type { Bookmark, Folder } from "@/server/db/bookmarks";
import { CollectionFolderTree } from "./collection-folder-tree";
import {
  clearCollectionCache,
  getCollectionCache,
  setCollectionCache,
} from "./collection-cache";

const mocks = vi.hoisted(() => ({
  listBookmarksAction: vi.fn(),
}));

vi.mock("@/features/collection/actions", () => ({
  listBookmarksAction: mocks.listBookmarksAction,
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

function bookmark(id: string, title: string): Bookmark {
  return {
    id,
    kind: "site",
    externalId: null,
    folderId: "f1",
    url: `https://example.com/${id}`,
    title,
    summary: null,
    note: null,
    tags: [],
    siteName: null,
    faviconUrl: null,
    coverUrl: null,
    meta: {},
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function page(offset: number, count: number, total: number) {
  return {
    ok: true as const,
    items: Array.from({ length: count }, (_, index) =>
      bookmark(`f1-${offset + index}`, `条目 ${offset + index}`),
    ),
    total,
    page: 1,
    pageSize: 15,
  };
}

const folders: Folder[] = [
  { id: "f1", name: "项目", parentId: null, position: 0, count: 40 },
  { id: "f2", name: "子项目", parentId: "f1", position: 0, count: 3 },
];

const state = { folder: null, tag: null, q: "", sort: "recent" as const };
const userId = "11111111-1111-4111-8111-111111111111";
const cacheKey = collectionCacheKey(userId, toCollectionQuery({ ...state, folder: "f1" }, folders, "site"));

function renderTree(onOpen = vi.fn()) {
  render(
    <CollectionFolderTree
      userId={userId}
      kind="site"
      folders={folders}
      parentId={null}
      state={state}
      onOpen={onOpen}
      onEditBookmark={vi.fn()}
      onDeleteBookmark={vi.fn()}
    />,
  );
  return onOpen;
}

describe("CollectionFolderTree", () => {
  beforeEach(() => {
    clearCollectionCache();
    vi.clearAllMocks();
    mocks.listBookmarksAction.mockImplementation(async ({ page: pageNumber }: { page: number }) => {
      if (pageNumber === 1) return page(1, 15, 40);
      if (pageNumber === 2) return page(16, 15, 40);
      return page(31, 10, 40);
    });
  });

  it("expands, prefetches two pages into the cache, and collapses", async () => {
    const user = userEvent.setup();
    renderTree();

    await user.click(screen.getByRole("button", { name: "展开 项目" }));
    expect(await screen.findByText("条目 1")).toBeInTheDocument();
    expect(await screen.findByText("条目 30")).toBeInTheDocument();
    expect(screen.queryByText("条目 31")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /进入文件夹/ })).not.toBeInTheDocument();

    expect(mocks.listBookmarksAction).toHaveBeenCalledTimes(2);
    expect(mocks.listBookmarksAction).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        kind: "site",
        folderIds: ["f1"],
        q: "",
        page: 1,
        pageSize: 15,
      }),
    );
    expect(mocks.listBookmarksAction).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ folderIds: ["f1"], page: 2, pageSize: 15 }),
    );

    const cached = getCollectionCache(cacheKey);
    expect(cached?.items).toHaveLength(30);
    expect(cached?.pages).toBe(2);
    expect(cached?.total).toBe(40);

    await user.click(screen.getByRole("button", { name: "收起 项目" }));
    expect(screen.queryByText("条目 1")).not.toBeInTheDocument();
  });

  it("opens a folder whose query matches the prefetched cache key", async () => {
    const user = userEvent.setup();
    const onOpen = renderTree();

    await user.click(screen.getByRole("button", { name: "展开 项目" }));
    expect(await screen.findByText("条目 1")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "打开 项目" }));
    expect(onOpen).toHaveBeenCalledWith("f1");
    expect(getCollectionCache(cacheKey)?.pages).toBe(2);
  });

  it("shows cached pages immediately without requesting again", async () => {
    const user = userEvent.setup();
    setCollectionCache(cacheKey, { items: page(1, 30, 40).items, total: 40, pages: 2 });
    renderTree();

    await user.click(screen.getByRole("button", { name: "展开 项目" }));
    expect(screen.getByText("条目 1")).toBeInTheDocument();
    expect(screen.getByText("条目 30")).toBeInTheDocument();
    expect(mocks.listBookmarksAction).not.toHaveBeenCalled();
  });

  it("does not use another account's preview cache", async () => {
    const user = userEvent.setup();
    const otherKey = collectionCacheKey("other-user", toCollectionQuery({ ...state, folder: "f1" }, folders, "site"));
    setCollectionCache(otherKey, { items: [bookmark("private", "其他账号的私人收藏")], total: 1, pages: 1 });
    mocks.listBookmarksAction.mockResolvedValue({ ok: false, code: "UNKNOWN", message: "加载失败" });
    renderTree();
    await user.click(screen.getByRole("button", { name: "展开 项目" }));
    expect(await screen.findByText("加载失败")).toBeInTheDocument();
    expect(screen.queryByText("其他账号的私人收藏")).not.toBeInTheDocument();
    expect(mocks.listBookmarksAction).toHaveBeenCalledWith(expect.objectContaining({ expectedUserId: userId }));
  });

  it("discards the first preview page when the session expires while loading the second", async () => {
    const user = userEvent.setup();
    mocks.listBookmarksAction
      .mockResolvedValueOnce(page(1, 15, 40))
      .mockResolvedValueOnce({ ok: false, code: "UNAUTHENTICATED", message: "账号已切换" });
    renderTree();
    await user.click(screen.getByRole("button", { name: "展开 项目" }));
    expect(await screen.findByText("账号已切换")).toBeInTheDocument();
    expect(screen.queryByText("条目 1")).not.toBeInTheDocument();
    expect(getCollectionCache(cacheKey)).toBeUndefined();
  });

  it("loads one more page at a time and updates the cache", async () => {
    const user = userEvent.setup();
    renderTree();

    await user.click(screen.getByRole("button", { name: "展开 项目" }));
    expect(await screen.findByText("条目 30")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "加载更多" }));
    expect(await screen.findByText("条目 40")).toBeInTheDocument();
    expect(mocks.listBookmarksAction).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 3, pageSize: 15 }),
    );

    const cached = getCollectionCache(cacheKey);
    expect(cached?.items).toHaveLength(40);
    expect(cached?.pages).toBe(3);
    expect(screen.queryByRole("button", { name: "加载更多" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /进入文件夹/ })).not.toBeInTheDocument();
    const regionId = screen.getByRole("button", { name: "收起 项目" }).getAttribute("aria-controls")!;
    expect(document.getElementById(regionId)?.children).toHaveLength(2);
  });

  it("supports keyboard expansion and tabs to the open button", async () => {
    const user = userEvent.setup();
    renderTree();

    const row = screen.getByRole("button", { name: "展开 项目" });
    row.focus();
    await user.keyboard("{Enter}");
    expect(await screen.findByText("条目 1")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "收起 项目" }));
    expect(screen.queryByText("条目 1")).not.toBeInTheDocument();

    screen.getByRole("button", { name: "展开 项目" }).focus();
    await user.keyboard(" ");
    expect(await screen.findByText("条目 1")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "收起 项目" }));

    await user.tab();
    expect(screen.getByRole("button", { name: "打开 项目" })).toHaveFocus();
  });

  it("shows only child folders when there are no direct bookmarks, and nothing for an empty leaf", async () => {
    const user = userEvent.setup();
    mocks.listBookmarksAction.mockResolvedValue({
      ok: true,
      items: [],
      total: 0,
      page: 1,
      pageSize: 15,
    });
    const onOpen = renderTree();

    await user.click(screen.getByRole("button", { name: "展开 项目" }));
    await waitFor(() => expect(mocks.listBookmarksAction).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText("加载中…")).not.toBeInTheDocument());
    expect(screen.queryByText("暂无收藏")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /进入文件夹/ })).not.toBeInTheDocument();
    const parentRegionId = screen.getByRole("button", { name: "收起 项目" }).getAttribute("aria-controls")!;
    expect(document.getElementById(parentRegionId)?.children).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "展开 子项目" }));
    await waitFor(() => expect(screen.queryByText("加载中…")).not.toBeInTheDocument());
    const leafRegionId = screen.getByRole("button", { name: "收起 子项目" }).getAttribute("aria-controls")!;
    expect(document.getElementById(leafRegionId)).toBeEmptyDOMElement();
    await user.click(screen.getByRole("button", { name: "打开 子项目" }));
    expect(onOpen).toHaveBeenCalledWith("f2");
  });

  it("renders child folders after expanding", async () => {
    const user = userEvent.setup();
    renderTree();

    await user.click(screen.getByRole("button", { name: "展开 项目" }));
    expect(
      await screen.findByRole("button", { name: "展开 子项目" }),
    ).toBeInTheDocument();
  });

  it("exposes larger touch target hooks on tree rows and the open button", () => {
    renderTree();

    const toggle = screen.getByRole("button", { name: "展开 项目" });
    expect(toggle).toHaveClass("collection-tree-toggle");
    expect(toggle.parentElement).toHaveClass("collection-tree-row");
    expect(screen.getByRole("button", { name: "打开 项目" })).toHaveClass(
      "collection-tree-open",
    );
  });
});
