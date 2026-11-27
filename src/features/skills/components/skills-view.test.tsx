import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { CollectionUrlState } from "@/features/collection/url-state";
import { SkillsView } from "./skills-view";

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
  useFolderNavigation: () => ({ path: [], childFolders: [] }),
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

vi.mock("../actions", () => ({
  getSkillSaveStateAction: vi.fn(),
  loadSkillDetailAction: vi.fn(),
  refreshSkillAction: vi.fn(),
  refreshSkillsAction: vi.fn(),
}));

vi.mock("./skill-drawer", () => ({
  SkillDrawer: () => null,
}));

const baseProps = {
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
  it("renders both tabs and the library search", () => {
    render(<SkillsView {...baseProps} />);

    expect(screen.getByRole("tab", { name: /我的 Skills/ })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /搜索 Skills/ })).toBeInTheDocument();
    expect(screen.getByLabelText("搜索我的 Skills")).toBeInTheDocument();
  });

  it("switches between the library and discovery tabs", async () => {
    const user = userEvent.setup();
    render(<SkillsView {...baseProps} />);

    await user.click(screen.getByRole("tab", { name: /搜索 Skills/ }));
    expect(screen.getByLabelText("搜索 skills.sh")).toBeInTheDocument();
    expect(screen.queryByLabelText("搜索我的 Skills")).not.toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /我的 Skills/ }));
    expect(screen.getByLabelText("搜索我的 Skills")).toBeInTheDocument();
    expect(screen.queryByLabelText("搜索 skills.sh")).not.toBeInTheDocument();
  });

  it("resets the discovery input after switching tabs", async () => {
    const user = userEvent.setup();
    render(<SkillsView {...baseProps} />);

    await user.click(screen.getByRole("tab", { name: /搜索 Skills/ }));
    await user.type(screen.getByLabelText("搜索 skills.sh"), "brain");
    expect(screen.getByLabelText("搜索 skills.sh")).toHaveValue("brain");

    await user.click(screen.getByRole("tab", { name: /我的 Skills/ }));
    await user.click(screen.getByRole("tab", { name: /搜索 Skills/ }));
    expect(screen.getByLabelText("搜索 skills.sh")).toHaveValue("");
  });

  it("keeps the library input after switching tabs", async () => {
    const user = userEvent.setup();
    render(<SkillsView {...baseProps} />);

    await user.type(screen.getByLabelText("搜索我的 Skills"), "note");
    await user.click(screen.getByRole("tab", { name: /搜索 Skills/ }));
    await user.click(screen.getByRole("tab", { name: /我的 Skills/ }));

    expect(screen.getByLabelText("搜索我的 Skills")).toHaveValue("note");
  });
});
