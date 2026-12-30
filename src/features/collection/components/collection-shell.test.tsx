import { startNavigationProgress } from "@/components/navigation-progress";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { CollectionShell } from "./collection-shell";
import type { ShellNavConfig } from "./shell-config";

vi.mock("@/components/navigation-progress", () => ({ startNavigationProgress: vi.fn() }));
vi.mock("next/link", () => ({
  default: ({ prefetch, onNavigate, ...props }: React.ComponentProps<"a"> & {
    prefetch?: boolean;
    onNavigate?: () => void;
  }) => (
    <a {...props} data-prefetch={String(prefetch)} onClick={event => {
      event.preventDefault();
      onNavigate?.();
    }} />
  ),
  useLinkStatus: () => ({ pending: false }),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/sites", useSearchParams: () => new URLSearchParams("folder=design") }));
vi.mock("@/features/settings/components/settings-dialog", () => ({ SettingsDialog: () => null }));
vi.mock("@/features/sites/actions", () => ({ createFolderAction: vi.fn(), renameFolderAction: vi.fn(), deleteFolderAction: vi.fn() }));
vi.mock("@/features/collection/reads", () => ({ readBookmarks: vi.fn(async () => ({ ok: true, items: [], total: 0 })) }));

const site: ShellNavConfig & { userId: string } = {
  userId: "owner",
  kind: "site", email: "test@example.com",
  settings: { displayName: null, avatarUrl: null },
  folders: [{ id: "design", name: "设计", parentId: null, position: 0, count: 1 }],
  tags: [{ name: "阅读", count: 2 }], folder: null, tag: null,
  stats: { total: 3, thisWeek: 0 }, unfiledCount: 0,
  onFolder: vi.fn(), onTag: vi.fn(), onAll: vi.fn(),
};

const memos: ShellNavConfig & { userId: string } = {
  userId: "owner",
  kind: "memos", email: "test@example.com",
  settings: { displayName: null, avatarUrl: null },
  tags: [], tag: null, onTag: vi.fn(),
  memoView: "all", memoTotals: { note: 1, inbox: 0, done: 0, today: 0 }, onMemoView: vi.fn(),
  memoTags: [{ type: "note", name: "灵感", count: 1 }], onMemoTag: vi.fn(), onManageMemoTags: vi.fn(),
};

function renderShell(props: Partial<React.ComponentProps<typeof CollectionShell>> = {}) {
  return render(
    <CollectionShell sidebar={site} path={[]} onRoot={vi.fn()} onSearch={vi.fn()} primary={{ label: "新增收藏", icon: null, onClick: vi.fn() }} {...props}>
      内容
    </CollectionShell>,
  );
}

it("opens memo tags from a topbar hover menu and closes it with Escape", async () => {
  const user = userEvent.setup();
  renderShell({ sidebar: memos });
  expect(screen.queryByRole("button", { name: "打开目录" })).toBeNull();
  const trigger = within(screen.getByRole("navigation", { name: "随记导航" })).getByRole("button", { name: "标签" });
  await user.click(trigger);
  expect(trigger).toHaveAttribute("aria-expanded", "true");
  expect(document.querySelector(".hover-menu-panel")).not.toBeNull();
  expect(screen.queryByRole("dialog")).toBeNull();
  await user.keyboard("{Escape}");
  expect(document.querySelector(".hover-menu-panel")).toBeNull();
  expect(trigger).toHaveFocus();
});

it("uses hover menus for folders and tags on collection pages instead of the directory panel", async () => {
  const user = userEvent.setup();
  renderShell();
  const nav = within(screen.getByRole("navigation", { name: "收藏导航" }));
  expect(screen.queryByRole("button", { name: "打开目录" })).toBeNull();
  await user.click(nav.getByRole("button", { name: "全部" }));
  expect(site.onAll).toHaveBeenCalledTimes(1);
  await user.click(nav.getByRole("button", { name: "文件夹" }));
  expect(screen.getByRole("menuitem", { name: /^设计/ })).toBeInTheDocument();
  await user.keyboard("{Escape}");
  await user.click(nav.getByRole("button", { name: "标签" }));
  expect(screen.getByRole("menuitem", { name: "筛选标签 阅读" })).toBeInTheDocument();
});

it("replaces the sidebar with a bottom dock that keeps the active page's filters", () => {
  const { container } = renderShell();
  expect(container.querySelector("aside")).toBeNull();
  const dock = within(screen.getByRole("navigation", { name: "主导航" }));
  expect(dock.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
    "/sites?folder=design",
    "/ai/skills",
    "/memos",
    "/me",
  ]);
  expect(dock.getByRole("link", { name: "网站" })).toHaveAttribute("aria-current", "page");
  expect(screen.getAllByRole("button", { name: "新增收藏" })).toHaveLength(1);
});

it("shows the current location as the page heading with its count", () => {
  renderShell({ path: [{ id: "a", name: "设计" }, { id: "b", name: "参考" }], count: 12, onPathFolder: vi.fn() });
  expect(screen.getByRole("heading", { level: 1, name: "参考" })).toBeInTheDocument();
  expect(within(screen.getByRole("navigation", { name: "上级位置" })).getByRole("button", { name: "设计" })).toBeInTheDocument();
  expect(screen.getByText("12")).toBeInTheDocument();
});

it("keeps the quick theme shortcut in the topbar after the sidebar is retired", () => {
  renderShell();
  expect(screen.getByRole("button", { name: /切换到(深色|浅色)模式/ })).toBeInTheDocument();
});

it("keeps discovery out of Skills navigation and search out of the Dock", () => {
  renderShell({ sidebar: { ...site, kind: "skill" } });
  expect(screen.getByRole("button", { name: "全局搜索" })).toHaveTextContent("⌘K");
  expect(screen.queryByRole("button", { name: /发现/ })).toBeNull();
  expect(document.querySelector(".app-dock input")).toBeNull();
});

it("offers four memo controls and keeps the todo chip active for done items", async () => {
  renderShell({ sidebar: { ...memos, memoView: "done" } });
  const nav = within(screen.getByRole("navigation", { name: "随记导航" }));
  expect(nav.getAllByRole("button")).toHaveLength(4);
  expect(nav.queryByText("今日记录")).toBeNull();
  for (const [name, view] of [["全部", "all"], ["笔记", "note"], ["待办", "inbox"]]) {
    await userEvent.setup().click(nav.getByRole("button", { name }));
    expect(memos.onMemoView).toHaveBeenLastCalledWith(view);
  }
  expect(nav.getByRole("button", { name: "待办" })).toHaveAttribute("aria-current", "page");
});

afterEach(() => vi.unstubAllGlobals());

function mobileShell(sidebar: React.ComponentProps<typeof CollectionShell>["sidebar"]) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(max-width: 767px)",
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  return renderShell({ sidebar });
}

it("shows static module name in mobile topbar and memo navigation in the second-row capsule", async () => {
  const user = userEvent.setup();
  const { rerender } = mobileShell({ ...memos, memoView: "done" });
  const home = screen.getByRole("link", { name: "收藏夹首页" });
  expect(home.querySelector("img")).toHaveClass("shrink-0");
  expect(home.querySelector(".brand-title")).toHaveTextContent("随记");
  expect(home.querySelector(".brand-subtitle")).toHaveTextContent(/^1 条随记$/);
  expect(document.querySelector(".mobile-page-name")).toHaveTextContent("随记");
  expect(screen.queryByRole("button", { name: "切换视图" })).toBeNull();

  const bar = document.querySelector(".mobile-tag-bar")!;
  expect(bar).not.toBeNull();
  const nav = within(bar as HTMLElement);
  expect(nav.getByRole("button", { name: "待办" })).toHaveAttribute("aria-current", "page");
  await user.click(nav.getByRole("button", { name: "笔记" }));
  expect(memos.onMemoView).toHaveBeenLastCalledWith("note");

  // Switch to all view and open 标签 bottom sheet
  rerender(
    <CollectionShell sidebar={memos} path={[]} onRoot={vi.fn()} onSearch={vi.fn()} primary={{ label: "新增收藏", icon: null, onClick: vi.fn() }}>
      内容
    </CollectionShell>,
  );
  const tagTrigger = within(document.querySelector(".mobile-tag-bar") as HTMLElement).getByRole("button", { name: "标签" });
  await user.click(tagTrigger);
  const sheet = within(screen.getByRole("dialog", { name: "标签" }));
  await user.click(sheet.getByRole("button", { name: "筛选随记标签 灵感" }));
  expect(memos.onMemoTag).toHaveBeenCalledWith("灵感", "note");
  expect(screen.queryByRole("dialog")).toBeNull();
});

it.each([
  ["site", "网站"],
  ["skill", "Skills"],
] as const)("shows %s title in mobile topbar and opens folder/tag sheets from the second-row capsule", async (kind, expectedTitle) => {
  const user = userEvent.setup();
  mobileShell({ ...site, kind, folder: "design" });
  expect(document.querySelector(".mobile-page-name")).toHaveTextContent(expectedTitle);
  expect(screen.queryByRole("button", { name: "切换视图" })).toBeNull();

  const bar = within(document.querySelector(".mobile-tag-bar") as HTMLElement);
  await user.click(bar.getByRole("button", { name: "文件夹" }));
  const folderSheet = within(screen.getByRole("dialog", { name: "文件夹" }));
  await user.click(folderSheet.getByRole("menuitem", { name: /^设计/ }));
  await user.click(folderSheet.getByRole("menuitem", { name: "打开「设计」" }));
  expect(site.onFolder).toHaveBeenCalledWith("design");
  expect(screen.queryByRole("dialog")).toBeNull();

  const tagTrigger = bar.getByRole("button", { name: "标签" });
  await user.click(tagTrigger);
  const tagSheet = within(screen.getByRole("dialog", { name: "标签" }));
  await user.click(tagSheet.getByRole("menuitem", { name: "筛选标签 阅读" }));
  expect(site.onTag).toHaveBeenCalledWith("阅读");
  expect(screen.queryByRole("dialog")).toBeNull();

  await user.click(tagTrigger);
  await user.click(screen.getByRole("button", { name: "关闭标签" }));
  expect(tagTrigger).toHaveFocus();
});

it.each(["skill", "prompt", "term"] as const)("marks AI and the %s subpage as current", kind => {
  renderShell({ sidebar: { ...site, kind } });
  expect(screen.getByRole("link", { name: "AI" })).toHaveAttribute("aria-current", "page");
  const links = within(screen.getByRole("navigation", { name: "AI 子模块" })).getAllByRole("link");
  expect(links.map(link => link.getAttribute("href"))).toEqual(["/ai/skills", "/ai/prompts", "/ai/terms"]);
  expect(links.filter(link => link.getAttribute("aria-current") === "page").map(link => link.textContent))
    .toEqual([kind === "skill" ? "Skills" : kind === "prompt" ? "Prompts" : "术语"]);
});

it.each([site, memos])("hides the AI switcher on $kind", sidebar => {
  renderShell({ sidebar });
  expect(screen.queryByRole("navigation", { name: "AI 子模块" })).toBeNull();
});

it.each(["mouseEnter", "pointerDown", "focus"] as const)("warms only the inactive AI link on %s", intent => {
  renderShell({ sidebar: { ...site, kind: "skill" } });
  const active = screen.getByRole("link", { name: "Skills" });
  const target = screen.getByRole("link", { name: "Prompts" });
  fireEvent[intent](active);
  expect(target).toHaveAttribute("data-prefetch", "false");
  fireEvent[intent](target);
  expect(target).toHaveAttribute("data-prefetch", "true");
  expect(active).toHaveAttribute("data-prefetch", "false");
  fireEvent.click(target);
  expect(startNavigationProgress).toHaveBeenCalled();
});

it("keeps the AI link usable without prefetching on offline focus", () => {
  const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  try {
    renderShell({ sidebar: { ...site, kind: "skill" } });
    const target = screen.getByRole("link", { name: "Prompts" });
    fireEvent.focus(target);
    expect(target).toHaveAttribute("data-prefetch", "false");
    expect(target).toHaveAttribute("href", "/ai/prompts");
    online.mockReturnValue(true);
    fireEvent.mouseEnter(target);
    expect(target).toHaveAttribute("data-prefetch", "true");
  } finally {
    online.mockRestore();
  }
});

it("does not prefetch the redirect or the profile separately from the Dock", () => {
  renderShell();
  expect(screen.getByRole("link", { name: "收藏夹首页" })).toHaveAttribute("data-prefetch", "false");
  expect(screen.getByRole("link", { name: "个人中心" })).toHaveAttribute("data-prefetch", "false");
});

it("renders the desktop topbar avatar link and passes avatar into AppDock", () => {
  renderShell({
    sidebar: {
      ...site,
      settings: { displayName: "阿明", avatarUrl: null },
    },
  });
  const topbarAvatar = screen.getByRole("link", { name: "个人中心：阿明" });
  expect(topbarAvatar).toHaveAttribute("href", "/me");
  expect(topbarAvatar).toHaveClass("topbar-avatar-link");
  expect(topbarAvatar.querySelector(".user-avatar-fallback")).toHaveTextContent("阿");

  const dockMe = screen.getByRole("link", { name: "我的" });
  expect(dockMe.querySelector(".dock-avatar")).toHaveTextContent("阿");
});
