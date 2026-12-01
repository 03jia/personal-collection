import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { CollectionSidebar, type SidebarProps } from "./collection-sidebar";

vi.mock("next/link", () => ({
  default: (props: ComponentProps<"a">) => (
    <a href={props.href} aria-label={props["aria-label"]} aria-current={props["aria-current"]} title={props.title} onClick={(event) => {
      event.preventDefault();
      props.onClick?.(event);
    }}>{props.children}</a>
  ),
  useLinkStatus: () => ({ pending: false }),
}));
vi.mock("./folder-rail", () => ({ FolderRail: () => null }));
vi.mock("./logout-button", () => ({ LogoutButton: () => null }));
vi.mock("@/features/settings/components/settings-dialog", () => ({ SettingsDialog: () => null }));

const baseProps: SidebarProps = {
  kind: "site",
  email: "test@example.com",
  settings: { displayName: "测试账号", avatarUrl: null, aiPrompt: null, aiActiveAccountId: null, aiAccounts: [] },
  folders: [], tags: [], folder: null, tag: null,
  stats: { total: 0, thisWeek: 0 }, unfiledCount: 0,
  onCreate: vi.fn(), onFolder: vi.fn(), onTag: vi.fn(),
};

describe("CollectionSidebar memos", () => {
  it.each([false, true])("keeps the theme shortcut beside settings when collapsed=%s", (collapsed) => {
    render(<CollectionSidebar {...baseProps} collapsed={collapsed} />);
    const toggle = screen.getByRole("button", { name: "切换到深色模式" });
    expect(toggle).toHaveAttribute("title", "切换到深色模式");
    expect(toggle.parentElement).toBe(screen.getByRole("button", { name: "设置" }).parentElement);
  });
  it.each(["site", "skill"] as const)("shows an inbox link and positive count for %s", (kind) => {
    render(<CollectionSidebar {...baseProps} kind={kind} memosInbox={3} />);
    const link = screen.getByRole("link", { name: "随记" });
    expect(link).toHaveAttribute("href", "/memos");
    expect(within(link).getByText("3")).toBeInTheDocument();
  });

  it.each([0, undefined])("hides the count when it is %s", (memosInbox) => {
    render(<CollectionSidebar {...baseProps} memosInbox={memosInbox} />);
    expect(screen.getByRole("link", { name: "随记" })).toHaveTextContent(/^随记$/);
  });

  it("places memos beside the site and skills destinations in the main navigation", () => {
    render(<CollectionSidebar {...baseProps} memosInbox={2} />);
    const navigation = within(screen.getByRole("navigation", { name: "主要导航" }));
    expect(navigation.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/sites",
      "/skills",
      "/memos",
    ]);
  });

  it("shows only the icon and title when collapsed", () => {
    render(<CollectionSidebar {...baseProps} memosInbox={3} collapsed />);
    const link = screen.getByRole("link", { name: "随记" });
    expect(link).toHaveAttribute("title", "随记");
    expect(link).toHaveTextContent("");
    expect(link.querySelector("svg")).toBeInTheDocument();
    expect(within(link).queryByText("3")).not.toBeInTheDocument();
  });

  it("closes the mobile navigation after following the link", async () => {
    const onNavigate = vi.fn();
    render(<CollectionSidebar {...baseProps} memosInbox={1} onNavigate={onNavigate} />);
    await userEvent.setup().click(screen.getByRole("link", { name: "随记" }));
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });

  it("shows memo views and tags, including an active tag outside the first eight", async () => {
    const onMemoView = vi.fn();
    const onTag = vi.fn();
    const onNavigate = vi.fn();
    render(<CollectionSidebar
      kind="memos" email={baseProps.email} settings={baseProps.settings}
      onCreate={vi.fn()} onTag={onTag} onMemoTag={onTag} onManageMemoTags={vi.fn()} onNavigate={onNavigate}
      memoView="inbox" onMemoView={onMemoView}
      memoTotals={{ note: 7, inbox: 2, done: 3, today: 4 }} tag="标签9"
      tags={[]} memoTags={Array.from({ length: 10 }, (_, i) => ({ type: "todo", name: `标签${i}`, count: 10 - i }))}
    />);
    const navigation = within(screen.getByRole("navigation", { name: "随记视图" }));
    expect(navigation.getByRole("button", { name: "全部随记" })).toHaveTextContent("12");
    expect(navigation.getByRole("button", { name: "笔记" })).toHaveTextContent("7");
    expect(navigation.getByRole("button", { name: "待处理" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "随记" })).toHaveAttribute("aria-current", "page");
    const user = userEvent.setup();
    await user.click(navigation.getByRole("button", { name: "今日记录" }));
    expect(onMemoView).toHaveBeenCalledWith("today");
    expect(onNavigate).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("文件夹")).not.toBeInTheDocument();

    const activeTag = screen.getByRole("button", { name: "筛选随记标签 标签9" });
    expect(activeTag).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "收起待办标签" }));
    expect(screen.getByRole("button", { name: "筛选随记标签 标签9" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "筛选随记标签 标签0" })).not.toBeInTheDocument();
    await user.click(activeTag);
    expect(onTag).toHaveBeenCalledWith(undefined, "todo");
    await user.click(screen.getByRole("button", { name: "展开待办标签" }));
    await user.click(screen.getByRole("button", { name: "查看全部 10 个待办标签" }));
    expect(screen.getByRole("dialog", { name: "全部待办标签" })).toBeInTheDocument();
  });

  it.each(["inbox", "done"] as const)("groups todo states under a non-interactive label and keeps %s selected", async (memoView) => {
    const onMemoView = vi.fn();
    const onNavigate = vi.fn();
    render(<CollectionSidebar kind="memos" email={baseProps.email} settings={baseProps.settings}
      memoView={memoView} memoTotals={{ note: 7, inbox: 2, done: 3 }} onMemoView={onMemoView}
      onCreate={vi.fn()} onTag={vi.fn()} onNavigate={onNavigate} tags={[]} tag={null}
      memoTags={[]} onMemoTag={vi.fn()} onManageMemoTags={vi.fn()} />);
    const navigation = within(screen.getByRole("navigation", { name: "随记视图" }));
    const todos = within(navigation.getByRole("group", { name: "待办" }));
    expect(todos.getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual(["待处理", "已完成"]);
    expect(todos.getByText("5", { exact: true })).toBeInTheDocument();
    expect(todos.getByRole("button", { name: "待处理" })).toHaveTextContent("2");
    expect(todos.getByRole("button", { name: "已完成" })).toHaveTextContent("3");
    expect(todos.getByRole("button", { name: memoView === "inbox" ? "待处理" : "已完成" })).toHaveAttribute("aria-current", "page");
    expect(navigation.queryByRole("button", { name: "待办" })).not.toBeInTheDocument();
    expect(todos.queryByRole("button", { name: "笔记" })).not.toBeInTheDocument();
    const user = userEvent.setup();
    todos.getByRole("button", { name: "待处理" }).focus();
    await user.keyboard("{Enter}");
    expect(onMemoView).toHaveBeenLastCalledWith("inbox");
    todos.getByRole("button", { name: "已完成" }).focus();
    await user.keyboard("{Enter}");
    expect(onMemoView).toHaveBeenLastCalledWith("done");
    expect(onNavigate).toHaveBeenCalledTimes(2);
  });
});
