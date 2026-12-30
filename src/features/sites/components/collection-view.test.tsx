import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { CollectionUrlState } from "@/features/collection/url-state";
import type { Bookmark, Folder } from "@/server/db/bookmarks";
import { useHotkey } from "@/components/use-hotkey";
import { CollectionView } from "./collection-view";

const paged = vi.hoisted(() => ({
  items: [] as Bookmark[],
  total: 0,
  hasMore: false,
  loadingMore: false,
  loadMoreError: null as string | null,
  selectingAll: false,
  loadMore: vi.fn(),
  loadAllIds: vi.fn(async () => null as { ids: string[]; truncated: boolean } | null),
  reload: vi.fn(),
}));

const selectionState = vi.hoisted(() => ({
  selecting: false,
  selected: new Set<string>(),
  setSelected: vi.fn(),
  toggleAll: vi.fn(),
  lastOptions: null as { clearSelectingOnDelete?: boolean } | null,
}));

const dialogState = vi.hoisted(() => ({
  onSaved: undefined as (() => void) | undefined,
  editing: null as Bookmark | null,
  setConfirmDelete: vi.fn(),
  createFolderAction: vi.fn(),
}));

vi.mock("../actions", () => ({
  createFolderAction: dialogState.createFolderAction,
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

vi.mock("@/components/use-hotkey", () => ({ useHotkey: vi.fn() }));

type MockSidebar = {
  memosInbox?: number;
  folders: Folder[];
  folder: string | null;
  onFolder: (id: string | null) => void;
  onFolderCreated?: (folder: { id: string; name: string; parentId: string | null }) => void;
  onFolderDeleted?: (id: string) => void;
};

const shellState = vi.hoisted(() => ({
  sidebar: null as MockSidebar | null,
}));

vi.mock("@/features/collection/components/collection-shell", () => ({
  CollectionShell: ({
    sidebar,
    children,
    overlay,
  }: {
    sidebar: MockSidebar;
    children: ReactNode;
    overlay?: ReactNode;
  }) => {
    shellState.sidebar = sidebar;
    return (
      <div>
        <aside data-testid="sidebar">
          {sidebar.folders.map((item) => (
            <span key={item.id} data-testid={`sidebar-folder-${item.id}`} />
          ))}
        </aside>
        <main data-testid="main">{children}</main>
        {overlay}
      </div>
    );
  },
}));

vi.mock("@/features/collection/components/use-paged-bookmarks", () => ({
  usePagedBookmarks: () => ({
    items: paged.items,
    total: paged.total,
    loading: false,
    loadingMore: paged.loadingMore,
    loadMoreError: paged.loadMoreError,
    selectingAll: paged.selectingAll,
    error: null,
    errorCode: null,
    retry: vi.fn(),
    hasMore: paged.hasMore,
    loadMore: paged.loadMore,
    loadAllIds: paged.loadAllIds,
    reload: paged.reload,
  }),
}));

vi.mock("@/features/collection/components/use-collection", () => ({
  useFolderNavigation: (folders: Folder[], folder: string | null) => ({
    path: folder ? [{ id: folder, name: "AI 工具" }] : [],
    childFolders: folder ? folders.filter((item) => item.parentId === folder) : [],
  }),
  useBookmarkSelection: (options: { onChanged: () => void; clearSelectingOnDelete?: boolean }) => {
    selectionState.lastOptions = options;
    return {
      saved: options.onChanged,
      selecting: selectionState.selecting,
      setSelecting: vi.fn(),
      selected: selectionState.selected,
      setSelected: selectionState.setSelected,
      confirmDelete: null,
      setConfirmDelete: dialogState.setConfirmDelete,
      moving: false,
      toggleSelect: vi.fn(),
      toggleAll: selectionState.toggleAll,
      toggleSelecting: vi.fn(),
      handleDelete: vi.fn(),
      handleMove: vi.fn(),
    };
  },
}));

vi.mock("@/features/collection/use-url-state", async () => {
  const React = await import("react");
  return {
    useCollectionUrlState: (
      _kind: string,
      fallback: CollectionUrlState,
      initial?: CollectionUrlState,
    ) => {
      const [state, setState] = React.useState({ ...fallback, ...initial });
      const update = (patch: Partial<CollectionUrlState>) => {
        setState((previous) => ({ ...previous, ...patch }));
      };
      return { state, update };
    },
  };
});

vi.mock("./bookmark-dialog", () => ({
  BookmarkDialog: (props: { onSaved?: () => void; editing?: Bookmark | null }) => {
    dialogState.onSaved = props.onSaved;
    dialogState.editing = props.editing ?? null;
    return null;
  },
}));
vi.mock("./bookmark-import-dialog", () => ({ BookmarkImportDialog: () => null }));
vi.mock("./bookmarklet-dialog", () => ({ BookmarkletDialog: () => null }));
vi.mock("@/features/collection/components/tag-manager-dialog", () => ({
  TagManagerDialog: () => null,
}));

const folders: Folder[] = [
  { id: "ai-tools", name: "AI 工具", parentId: null, position: 0, count: 11 },
  ...Array.from({ length: 11 }, (_, index) => ({
    id: `child-${index + 1}`,
    name: `子文件夹 ${index + 1}`,
    parentId: "ai-tools",
    position: index,
    count: 0,
  })),
];

const baseProps = {
  userId: "11111111-1111-4111-8111-111111111111",
  kind: "site" as const,
  email: "me@example.com",
  settings: {
    displayName: null,
    avatarUrl: null,
  },
  initialItems: [],
  initialTotal: 0,
  initialKey: "initial",
  initialUrlState: {
    folder: "ai-tools",
    tag: null,
    q: "",
    sort: "recent",
  } satisfies CollectionUrlState,
  folders,
  tags: [],
  unfiledCount: 0,
  stats: { total: 0, thisWeek: 0 },
};

function bookmark(id: string, title: string): Bookmark {
  return {
    id,
    kind: "site",
    externalId: null,
    folderId: "ai-tools",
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

describe("CollectionView folder view mode", () => {
  beforeEach(() => {
    window.localStorage.clear();
    paged.items = [];
    paged.total = 0;
    paged.hasMore = false;
    paged.loadingMore = false;
    paged.loadMoreError = null;
    paged.selectingAll = false;
    paged.loadMore.mockClear();
    paged.loadAllIds.mockReset();
    paged.loadAllIds.mockResolvedValue(null);
    paged.reload.mockClear();
    selectionState.selecting = false;
    selectionState.selected = new Set();
    selectionState.setSelected.mockClear();
    selectionState.toggleAll.mockClear();
    selectionState.lastOptions = null;
    shellState.sidebar = null;
    dialogState.onSaved = undefined;
    dialogState.editing = null;
    dialogState.setConfirmDelete.mockClear();
    dialogState.createFolderAction.mockReset();
    dialogState.createFolderAction.mockResolvedValue({ ok: true, id: "new-folder-id" });
  });

  it("shows and clears a URL keyword without the old search field", async () => {
    render(<CollectionView {...baseProps} initialUrlState={{ ...baseProps.initialUrlState, q: "note", all: true }} />);
    expect(screen.getByLabelText("清除搜索筛选")).toHaveTextContent("note");
    await userEvent.setup().click(screen.getByLabelText("清除搜索筛选"));
    expect(screen.queryByLabelText("清除搜索筛选")).toBeNull();
  });

  it("reloads the current list after the bookmark dialog saves", async () => {
    render(<CollectionView {...baseProps} />);
    const calls = vi.mocked(useHotkey).mock.calls.filter((call) => call[0] === "n");
    const openCreate = calls[calls.length - 1]?.[1] as (() => void) | undefined;
    expect(openCreate).toBeTypeOf("function");

    await act(async () => {
      openCreate?.();
    });
    expect(dialogState.onSaved).toBeTypeOf("function");

    await act(async () => {
      dialogState.onSaved?.();
    });
    expect(paged.reload).toHaveBeenCalledTimes(1);
  });

  it("passes the server memo count to the sidebar", () => {
    render(<CollectionView {...baseProps} memosInbox={7} />);
    expect(shellState.sidebar?.memosInbox).toBe(7);
  });

  it("switches non-root child folders from cards to rows in list view", async () => {
    const user = userEvent.setup();
    render(<CollectionView {...baseProps} />);

    expect(document.querySelectorAll(".folder-tile")).toHaveLength(11);

    await user.click(screen.getByRole("button", { name: "列表视图" }));

    expect(screen.getByRole("button", { name: "列表视图" })).toHaveAttribute("data-active", "true");
    expect(window.localStorage.getItem("pc.view.site")).toBe("list");
    expect(document.querySelector(".folder-tile")).not.toBeInTheDocument();
    expect(screen.getByText("子文件夹 1")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "打开 子文件夹 1" }),
    ).toBeInTheDocument();
  });

  it("keeps child folder cards in grid view", async () => {
    const user = userEvent.setup();
    render(<CollectionView {...baseProps} />);

    expect(document.querySelectorAll(".folder-tile")).toHaveLength(11);

    await user.click(screen.getByRole("button", { name: "列表视图" }));
    await user.click(screen.getByRole("button", { name: "网格视图" }));

    expect(screen.getByRole("button", { name: "网格视图" })).toHaveAttribute(
      "data-active",
      "true",
    );
    expect(document.querySelectorAll(".folder-tile")).toHaveLength(11);
  });

  it("uses compact cards for direct bookmarks in a mixed grid level", () => {
    paged.items = [bookmark("bookmark-1", "条目一"), bookmark("bookmark-2", "条目二")];
    paged.total = 2;

    render(<CollectionView {...baseProps} />);

    expect(document.querySelectorAll(".bookmark-card")).toHaveLength(0);
    expect(document.querySelectorAll("[data-compact-bookmark]")).toHaveLength(2);
    expect(screen.queryByRole("heading", { name: "子文件夹" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "收藏" })).not.toBeInTheDocument();
    const grid = document.querySelector(".folder-grid")!;
    expect(grid.children).toHaveLength(13);
    expect(grid.children[11]).toHaveAttribute("data-compact-bookmark");
    expect(within(grid as HTMLElement).getByText("条目一")).toBeInTheDocument();
    const tips = grid.querySelectorAll(".tip-hint");
    expect(tips.length).toBeGreaterThan(0);
    for (const action of tips) {
      expect(action.getAttribute("data-tip")).toBe(action.getAttribute("aria-label"));
      expect(action.getAttribute("data-tip")).toBeTruthy();
    }
  });

  it("uses compact rows for direct bookmarks in a mixed list level", async () => {
    paged.items = [bookmark("bookmark-1", "条目一"), bookmark("bookmark-2", "条目二")];
    paged.total = 2;
    const user = userEvent.setup();

    render(<CollectionView {...baseProps} />);
    await user.click(screen.getByRole("button", { name: "列表视图" }));

    expect(document.querySelectorAll("[data-compact-bookmark-row]")).toHaveLength(2);
    expect(document.querySelectorAll(".list-row")).toHaveLength(0);
    expect(screen.queryByRole("heading", { name: "子文件夹" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "收藏" })).not.toBeInTheDocument();
    const panel = document.querySelector(".list-panel")!;
    expect(panel.children).toHaveLength(13);
    expect(panel.children[11]).toHaveAttribute("data-compact-bookmark-row");
    const tips = panel.querySelectorAll(".tip-hint");
    expect(tips.length).toBeGreaterThan(0);
    for (const action of tips) {
      expect(action.getAttribute("data-tip")).toBe(action.getAttribute("aria-label"));
      expect(action.getAttribute("data-tip")).toBeTruthy();
    }
  });

  it("does not show an empty state when a mixed level has no direct bookmarks", () => {
    render(<CollectionView {...baseProps} />);

    expect(screen.getByText("子文件夹 1")).toBeInTheDocument();
    expect(screen.queryByText("没有匹配的收藏")).not.toBeInTheDocument();
  });

  it("keeps the regular card style in a leaf folder", () => {
    paged.items = [bookmark("bookmark-1", "叶子条目")];
    paged.total = 1;

    render(
      <CollectionView
        {...baseProps}
        folders={[{ id: "leaf", name: "叶子", parentId: null, position: 0, count: 1 }]}
        initialUrlState={{ folder: "leaf", tag: null, q: "", sort: "recent" }}
      />,
    );

    expect(document.querySelectorAll(".bookmark-card")).toHaveLength(1);
    expect(document.querySelector("[data-compact-bookmark]")).not.toBeInTheDocument();
  });

  it("keeps the empty state for a truly empty leaf folder", () => {
    render(
      <CollectionView
        {...baseProps}
        folders={[{ id: "leaf", name: "叶子", parentId: null, position: 0, count: 0 }]}
        initialUrlState={{ folder: "leaf", tag: null, q: "", sort: "recent" }}
      />,
    );

    expect(screen.getByText("没有匹配的收藏")).toBeInTheDocument();
    expect(screen.queryByText("子文件夹")).not.toBeInTheDocument();
  });

  it("shows a created folder in the sidebar and on the root folder wall before refresh", async () => {
    render(
      <CollectionView
        {...baseProps}
        initialUrlState={
          { folder: null, tag: null, q: "", sort: "recent" } satisfies CollectionUrlState
        }
      />,
    );

    await act(async () => {
      shellState.sidebar?.onFolderCreated?.({
        id: "fresh",
        name: "新文件夹",
        parentId: null,
      });
    });

    expect(screen.getByTestId("sidebar-folder-fresh")).toBeInTheDocument();
    expect(within(screen.getByTestId("main")).getByText("新文件夹")).toBeInTheDocument();

    await act(async () => {
      shellState.sidebar?.onFolder("fresh");
    });

    expect(shellState.sidebar?.folder).toBe("fresh");
  });

  it("removes a deleted folder and its subtree before server props arrive", async () => {
    const treeFolders: Folder[] = [
      { id: "parent", name: "项目", parentId: null, position: 0, count: 2 },
      { id: "child", name: "子项目", parentId: "parent", position: 0, count: 1 },
      { id: "other", name: "其他", parentId: null, position: 1, count: 0 },
    ];
    const props = {
      ...baseProps,
      folders: treeFolders,
      initialUrlState: {
        folder: null,
        tag: null,
        q: "",
        sort: "recent",
      } satisfies CollectionUrlState,
    };
    const { rerender } = render(<CollectionView {...props} />);

    await act(async () => {
      shellState.sidebar?.onFolderDeleted?.("parent");
    });

    expect(screen.queryByTestId("sidebar-folder-parent")).not.toBeInTheDocument();
    expect(screen.queryByTestId("sidebar-folder-child")).not.toBeInTheDocument();
    expect(within(screen.getByTestId("main")).queryByText("项目")).not.toBeInTheDocument();

    rerender(<CollectionView {...props} folders={[treeFolders[2]]} />);

    expect(screen.queryByTestId("sidebar-folder-parent")).not.toBeInTheDocument();
    expect(screen.queryByTestId("sidebar-folder-child")).not.toBeInTheDocument();
    expect(within(screen.getByTestId("main")).queryByText("项目")).not.toBeInTheDocument();
  });

  it("opens SiteDetailDialog on card click and wires tag, edit, and delete actions", async () => {
    const user = userEvent.setup();
    paged.items = [
      {
        ...bookmark("bookmark-1", "叶子详情条目"),
        folderId: "leaf",
        summary: "完整站点简介",
        note: "个人笔记内容",
        tags: ["效率"],
      },
    ];
    paged.total = 1;

    render(
      <CollectionView
        {...baseProps}
        folders={[{ id: "leaf", name: "叶子", parentId: null, position: 0, count: 1 }]}
        initialUrlState={{ folder: "leaf", tag: null, q: "", sort: "recent" }}
      />,
    );

    await user.click(screen.getByRole("button", { name: "叶子详情条目" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("完整站点简介")).toBeInTheDocument();
    expect(within(dialog).getByText("个人笔记内容")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "删除" }));
    expect(dialogState.setConfirmDelete).toHaveBeenCalledWith({
      ids: ["bookmark-1"],
      title: "叶子详情条目",
    });

    await user.click(within(dialog).getByRole("button", { name: "#效率" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "叶子详情条目" }));
    const reopened = await screen.findByRole("dialog");
    await user.click(within(reopened).getByRole("button", { name: "编辑" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(dialogState.editing?.id).toBe("bookmark-1");
  });

  it("auto-triggers loadMore when the bottom sentinel intersects and skips in wallMode", () => {
    const observers: {
      callback: IntersectionObserverCallback;
      options?: IntersectionObserverInit;
    }[] = [];
    const observe = vi.fn();
    const disconnect = vi.fn();
    class MockIntersectionObserver {
      constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        observers.push({ callback, options });
      }
      observe = observe;
      disconnect = disconnect;
      unobserve = vi.fn();
    }
    vi.stubGlobal("IntersectionObserver", MockIntersectionObserver);

    paged.items = [bookmark("bookmark-1", "条目一")];
    paged.total = 20;
    paged.hasMore = true;

    const { unmount } = render(
      <CollectionView
        {...baseProps}
        folders={[{ id: "leaf", name: "叶子", parentId: null, position: 0, count: 20 }]}
        initialUrlState={{ folder: "leaf", tag: null, q: "", sort: "recent" }}
      />,
    );

    const listObserver = observers.find((entry) => entry.options?.rootMargin === "240px 0px");
    expect(listObserver).toBeDefined();
    expect(observe).toHaveBeenCalledTimes(1);
    act(() => {
      listObserver?.callback(
        [{ isIntersecting: true } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
    });
    expect(paged.loadMore).toHaveBeenCalledTimes(1);
    unmount();
    expect(disconnect).toHaveBeenCalled();

    observers.length = 0;
    paged.loadMore.mockClear();
    render(
      <CollectionView
        {...baseProps}
        initialUrlState={{ folder: null, tag: null, q: "", sort: "recent" }}
      />,
    );
    expect(observers.find((entry) => entry.options?.rootMargin === "240px 0px")).toBeUndefined();
    for (const entry of observers) {
      act(() => {
        entry.callback(
          [{ isIntersecting: true } as IntersectionObserverEntry],
          {} as IntersectionObserver,
        );
      });
    }
    expect(paged.loadMore).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("enables clearSelectingOnDelete and selects all matching IDs across pages", async () => {
    const user = userEvent.setup();
    paged.items = [bookmark("b1", "条目 1"), bookmark("b2", "条目 2")];
    paged.total = 20;
    paged.loadAllIds.mockResolvedValue({ ids: ["b1", "b2", "b3"], truncated: false });
    selectionState.selecting = true;
    selectionState.selected = new Set(["b1", "b2"]);

    const { rerender } = render(
      <CollectionView
        {...baseProps}
        folders={[{ id: "leaf", name: "叶子", parentId: null, position: 0, count: 20 }]}
        initialUrlState={{ folder: "leaf", tag: null, q: "", sort: "recent" }}
      />,
    );

    expect(selectionState.lastOptions?.clearSelectingOnDelete).toBe(true);

    const checkbox = screen.getByLabelText("全选") as HTMLInputElement;
    expect(checkbox.checked).toBe(false);
    await user.click(checkbox);

    expect(paged.loadAllIds).toHaveBeenCalledTimes(1);
    expect(selectionState.setSelected).toHaveBeenCalledWith(new Set(["b1", "b2", "b3"]));

    selectionState.selected = new Set(Array.from({ length: 20 }, (_, i) => `b${i}`));
    selectionState.setSelected.mockClear();
    rerender(
      <CollectionView
        {...baseProps}
        folders={[{ id: "leaf", name: "叶子", parentId: null, position: 0, count: 20 }]}
        initialUrlState={{ folder: "leaf", tag: null, q: "", sort: "recent" }}
      />,
    );

    expect((screen.getByLabelText("全选") as HTMLInputElement).checked).toBe(true);
    await user.click(screen.getByLabelText("全选"));
    expect(selectionState.setSelected).toHaveBeenCalledWith(new Set());
  });

  it("shows New Folder button in root wallMode and inside subfolders with current folder as default parent", async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <CollectionView
        {...baseProps}
        initialUrlState={{ folder: null, tag: null, q: "", sort: "recent" }}
      />,
    );

    await user.click(screen.getByRole("button", { name: "新建文件夹" }));
    const rootDialog = await screen.findByRole("dialog", { name: "新建文件夹" });
    expect(within(rootDialog).getByRole("button", { name: "选择上级文件夹" })).toHaveTextContent(
      "根目录",
    );
    await user.click(within(rootDialog).getByRole("button", { name: "取消" }));
    unmount();

    render(<CollectionView {...baseProps} />);
    await user.click(screen.getByRole("button", { name: "新建文件夹" }));
    const subDialog = await screen.findByRole("dialog", { name: "新建文件夹" });
    expect(within(subDialog).getByRole("button", { name: "选择上级文件夹" })).toHaveTextContent(
      "AI 工具",
    );

    await user.type(within(subDialog).getByRole("textbox", { name: "文件夹名称" }), "新子目录");
    await user.click(within(subDialog).getByRole("button", { name: "创建" }));

    expect(dialogState.createFolderAction).toHaveBeenCalledWith("11111111-1111-4111-8111-111111111111", "site", "新子目录", "ai-tools");
  });
});
