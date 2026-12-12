import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { CollectionShell } from "./collection-shell";
import type { SidebarConfig } from "./collection-sidebar";

vi.mock("next/link", () => ({ default: ({ prefetch, ...props }: React.ComponentProps<"a"> & { prefetch?: boolean }) => <a {...props} data-prefetch={String(prefetch)} />, useLinkStatus: () => ({ pending: false }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/sites", useSearchParams: () => new URLSearchParams("folder=design") }));
vi.mock("./folder-rail", () => ({ FolderRail: () => null }));
vi.mock("./logout-button", () => ({ LogoutButton: () => null }));
vi.mock("@/features/settings/components/settings-dialog", () => ({ SettingsDialog: () => null }));
vi.mock("@/features/sites/actions", () => ({ createFolderAction: vi.fn(), renameFolderAction: vi.fn(), deleteFolderAction: vi.fn() }));
vi.mock("@/features/collection/actions", () => ({ listBookmarksAction: vi.fn() }));

const site: SidebarConfig = {
  kind: "site", email: "test@example.com",
  settings: { displayName: null, avatarUrl: null },
  folders: [{ id: "design", name: "设计", parentId: null, position: 0, count: 1 }],
  tags: [{ name: "阅读", count: 2 }], folder: null, tag: null,
  stats: { total: 3, thisWeek: 0 }, unfiledCount: 0,
  onFolder: vi.fn(), onTag: vi.fn(), onAll: vi.fn(),
};

const memos: SidebarConfig = {
  kind: "memos", email: "test@example.com",
  settings: { displayName: null, avatarUrl: null },
  tags: [], tag: null, onTag: vi.fn(),
  memoView: "all", memoTotals: { note: 1, inbox: 0, done: 0, today: 0 }, onMemoView: vi.fn(),
  memoTags: [], onMemoTag: vi.fn(), onManageMemoTags: vi.fn(),
};

function renderShell(props: Partial<React.ComponentProps<typeof CollectionShell>> = {}) {
  return render(
    <CollectionShell sidebar={site} path={[]} onRoot={vi.fn()} search={null} primary={{ label: "新增收藏", icon: null, onClick: vi.fn() }} {...props}>
      内容
    </CollectionShell>,
  );
}

it("opens the memo directory from the topbar, traps focus and returns it to the trigger", async () => {
  const user = userEvent.setup();
  renderShell({ sidebar: memos });
  const trigger = screen.getByRole("button", { name: "打开目录" });
  await user.click(trigger);
  let dialog = screen.getByRole("dialog", { name: "目录" });
  expect(dialog).toContainElement(document.activeElement as HTMLElement);
  expect(document.body.style.overflow).toBe("hidden");
  await user.click(within(dialog).getByRole("button", { name: "关闭目录" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
  expect(document.body.style.overflow).not.toBe("hidden");

  await user.click(trigger);
  dialog = screen.getByRole("dialog", { name: "目录" });
  const buttons = within(dialog).getAllByRole("button");
  buttons.at(-1)!.focus();
  await user.tab();
  expect(dialog).toContainElement(document.activeElement as HTMLElement);
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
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
    "/skills",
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
