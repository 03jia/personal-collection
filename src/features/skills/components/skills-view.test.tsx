import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { CollectionUrlState } from "@/features/collection/url-state";
import type { Folder } from "@/server/db/bookmarks";
import { SkillsView } from "./skills-view";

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
  setSelected: vi.fn(),
  setSelecting: vi.fn(),
}));

vi.mock("@/features/collection/components/collection-shell", () => ({
  CollectionShell: ({
    sidebar,
    children,
    overlay,
    primary,
  }: {
    sidebar: MockSidebar;
    children: ReactNode;
    overlay?: ReactNode;
    primary: { label: string; onClick: () => void };
  }) => {
    shellState.sidebar = sidebar;
    return (
      <div>
        <aside data-testid="sidebar">
          {sidebar.folders.map((item) => (
            <span key={item.id} data-testid={`sidebar-folder-${item.id}`} />
          ))}
        </aside>
        <button onClick={primary.onClick}>{primary.label}</button>
        <main data-testid="main">{children}</main>
        {overlay}
      </div>
    );
  },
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
  useFolderNavigation: () => ({ path: [] }),
  useBookmarkSelection: () => ({
    selecting: false,
    setSelecting: shellState.setSelecting,
    selected: new Set<string>(),
    setSelected: shellState.setSelected,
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

vi.mock("../actions", () => ({
  refreshSkillAction: vi.fn(),
  refreshSkillsAction: vi.fn(),
}));

vi.mock("./skill-drawer", () => ({
  SkillDrawer: () => null,
}));

const baseProps = {
  userId: "11111111-1111-4111-8111-111111111111",
  email: "me@example.com",
  settings: {
    displayName: null,
    avatarUrl: null,
  },
  initialItems: [],
  initialTotal: 0,
  initialKey: "initial",
  initialUrlState: {
    folder: null,
    tag: null,
    q: "",
    sort: "updated",
    tab: "library",
  } satisfies CollectionUrlState,
  folders: [],
  tags: [],
  unfiledCount: 0,
  stats: { total: 0, thisWeek: 0 },
  savedExternalIds: [],
  partialCount: 0,
};

describe("SkillsView", () => {
  it("passes the server memo count to the sidebar", () => {
    render(<SkillsView {...baseProps} memosInbox={7} />);
    expect(shellState.sidebar?.memosInbox).toBe(7);
  });

  it("exposes only one discover action", () => {
    render(<SkillsView {...baseProps} />);
    expect(screen.queryByLabelText("搜索我的 Skills")).toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "发现 Skill" })).toBeInTheDocument();
  });

  it("clears the selection when filtering out complete Skills", async () => {
    render(<SkillsView {...baseProps} stats={{ total: 2, thisWeek: 0 }} partialCount={1} />);
    shellState.setSelected.mockClear();
    shellState.setSelecting.mockClear();
    await userEvent.click(screen.getByRole("button", { name: /只看信息不完整/ }));
    expect(shellState.setSelected).toHaveBeenCalledWith(new Set());
    expect(shellState.setSelecting).toHaveBeenCalledWith(false);
  });

  it("shows the 80-character search limit before sending an invalid request", async () => {
    const user = userEvent.setup();
    render(<SkillsView {...baseProps} />);
    await user.click(screen.getByRole("button", { name: "发现 Skill" }));
    const dialog = within(await screen.findByRole("dialog", { name: "发现 Skills" }));
    await user.click(dialog.getByLabelText("搜索 skills.sh"));
    await user.paste("x".repeat(81));
    expect(dialog.getByRole("status")).toHaveTextContent("最多输入 80 个字符");
    expect(dialog.getByRole("button", { name: "搜索" })).toBeDisabled();
    await user.keyboard("{Backspace}");
    expect(dialog.getByRole("button", { name: "搜索" })).toBeEnabled();
  });

  it("opens discovery in a modal above the library and closes it", async () => {
    const user = userEvent.setup();
    render(<SkillsView {...baseProps} />);
    await user.click(screen.getByRole("button", { name: "发现 Skill" }));
    const dialog = await screen.findByRole("dialog", { name: "发现 Skills" });
    expect(within(dialog).getByLabelText("搜索 skills.sh")).toBeInTheDocument();
    expect(screen.queryByLabelText("搜索我的 Skills")).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "关闭发现" }));
    expect(screen.queryByRole("dialog", { name: "发现 Skills" })).toBeNull();
  });

  it("starts discovery with an empty field each time it opens", async () => {
    const user = userEvent.setup();
    render(<SkillsView {...baseProps} />);
    await user.click(screen.getByRole("button", { name: "发现 Skill" }));
    await user.type(await screen.findByLabelText("搜索 skills.sh"), "brain");
    expect(screen.getByLabelText("搜索 skills.sh")).toHaveValue("brain");
    await user.click(screen.getByRole("button", { name: "关闭发现" }));
    await user.click(screen.getByRole("button", { name: "发现 Skill" }));
    expect(await screen.findByLabelText("搜索 skills.sh")).toHaveValue("");
  });

  it("keeps the library keyword chip while discovery opens and closes", async () => {
    const user = userEvent.setup();
    render(<SkillsView {...baseProps} initialUrlState={{ ...baseProps.initialUrlState, q: "note" }} />);
    await user.click(screen.getByRole("button", { name: "发现 Skill" }));
    await user.click(await screen.findByRole("button", { name: "关闭发现" }));
    expect(screen.getByLabelText("清除搜索筛选")).toHaveTextContent("note");
    await user.click(screen.getByLabelText("清除搜索筛选"));
    expect(screen.queryByLabelText("清除搜索筛选")).toBeNull();
  });

  it("shows a created folder in the sidebar before refresh", async () => {
    render(<SkillsView {...baseProps} />);

    await act(async () => {
      shellState.sidebar?.onFolderCreated?.({
        id: "fresh",
        name: "新技能文件夹",
        parentId: null,
      });
      shellState.sidebar?.onFolder("fresh");
    });

    expect(screen.getByTestId("sidebar-folder-fresh")).toBeInTheDocument();
    expect(shellState.sidebar?.folder).toBe("fresh");
  });

  it("removes a deleted folder and its subtree before server props arrive", async () => {
    const treeFolders: Folder[] = [
      { id: "parent", name: "项目", parentId: null, position: 0, count: 2 },
      { id: "child", name: "子项目", parentId: "parent", position: 0, count: 1 },
    ];
    const { rerender } = render(<SkillsView {...baseProps} folders={treeFolders} />);

    await act(async () => {
      shellState.sidebar?.onFolderDeleted?.("parent");
    });

    expect(screen.queryByTestId("sidebar-folder-parent")).not.toBeInTheDocument();
    expect(screen.queryByTestId("sidebar-folder-child")).not.toBeInTheDocument();

    rerender(<SkillsView {...baseProps} folders={[]} />);

    expect(screen.queryByTestId("sidebar-folder-parent")).not.toBeInTheDocument();
    expect(screen.queryByTestId("sidebar-folder-child")).not.toBeInTheDocument();
  });
});
