import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { CollectionUrlState } from "@/features/collection/url-state";
import type { Folder } from "@/server/db/bookmarks";
import { CollectionView } from "./collection-view";

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

vi.mock("@/components/use-hotkey", () => ({ useHotkey: vi.fn() }));

vi.mock("@/features/collection/components/collection-shell", () => ({
  CollectionShell: ({
    children,
    overlay,
  }: {
    children: ReactNode;
    overlay?: ReactNode;
  }) => (
    <div>
      {children}
      {overlay}
    </div>
  ),
}));

vi.mock("@/features/collection/components/use-paged-bookmarks", () => ({
  usePagedBookmarks: () => ({
    items: [],
    total: 0,
    loading: false,
    loadingMore: false,
    loadMoreError: null,
    selectingAll: false,
    error: null,
    errorCode: null,
    retry: vi.fn(),
    hasMore: false,
    loadMore: vi.fn(),
    loadAllIds: vi.fn(async () => null),
    reload: vi.fn(),
  }),
}));

vi.mock("@/features/collection/components/use-collection", () => ({
  useFolderNavigation: (folders: Folder[], folder: string | null) => ({
    path: folder ? [{ id: folder, name: "AI 工具" }] : [],
    childFolders: folder ? folders.filter((item) => item.parentId === folder) : [],
  }),
  useBookmarkSelection: () => ({
    selecting: false,
    setSelecting: vi.fn(),
    selected: new Set<string>(),
    setSelected: vi.fn(),
    confirmDelete: null,
    setConfirmDelete: vi.fn(),
    moving: false,
    toggleSelect: vi.fn(),
    toggleAll: vi.fn(),
    toggleSelecting: vi.fn(),
    handleDelete: vi.fn(),
    handleMove: vi.fn(),
  }),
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

vi.mock("./bookmark-dialog", () => ({ BookmarkDialog: () => null }));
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
  kind: "site" as const,
  email: "me@example.com",
  settings: {
    displayName: null,
    avatarUrl: null,
    aiPrompt: null,
    aiActiveAccountId: null,
    aiAccounts: [],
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

describe("CollectionView folder view mode", () => {
  beforeEach(() => {
    window.localStorage.clear();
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
});
