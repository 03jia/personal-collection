import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, it, vi } from "vitest";
import { MobileDirectorySheet } from "./mobile-directory-sheet";
import type { SidebarConfig } from "./collection-sidebar";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/features/sites/actions", () => ({ createFolderAction: vi.fn(), renameFolderAction: vi.fn(), deleteFolderAction: vi.fn() }));

const folderSelected = vi.fn();
const base = {
  kind: "site" as const, email: "test@example.com",
  settings: { displayName: null, avatarUrl: null, aiPrompt: null, aiActiveAccountId: null, aiAccounts: [] },
  folders: [{ id: "parent", name: "设计", parentId: null, position: 0, count: 2 }, { id: "child", name: "参考", parentId: "parent", position: 0, count: 1 }],
  folder: null, tags: [{ name: "阅读", count: 2 }], tag: null,
  stats: { total: 3, thisWeek: 0 }, unfiledCount: 0,
  onCreate: vi.fn(), onTag: vi.fn(), onFolder: folderSelected, onManageTags: vi.fn(),
};

it.each(["site", "skill"] as const)("keeps %s folder management mounted beneath its child dialog", async (kind) => {
  const user = userEvent.setup(); const close = vi.fn();
  const config = { ...base, kind } as SidebarConfig;
  render(<MobileDirectorySheet sidebar={config} onClose={close} />);
  const parent = screen.getByRole("dialog", { name: "目录" });
  const directory = within(parent);
  expect(directory.queryByRole("navigation", { name: "主要导航" })).not.toBeInTheDocument();
  expect(directory.queryByText("账号")).not.toBeInTheDocument();
  await user.click(directory.getByRole("button", { name: "展开" }));
  expect(directory.getByRole("button", { name: "参考" })).toBeInTheDocument();
  expect(close).not.toHaveBeenCalled();
  const trigger = directory.getByRole("button", { name: "新建文件夹" });
  await user.click(trigger);
  const child = screen.getByRole("dialog", { name: "新建文件夹" });
  expect(parent).toBeInTheDocument();
  expect(child.parentElement).toBe(document.body);
  await user.keyboard("{Escape}");
  expect(child).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
  expect(document.body.style.overflow).toBe("hidden");
  await user.click(directory.getByRole("button", { name: "参考" }));
  expect(folderSelected).toHaveBeenLastCalledWith("child"); expect(close).toHaveBeenCalledOnce();
});

it("browses memo tag categories without closing, and closes only after a filter selection", async () => {
  const user = userEvent.setup(); const close = vi.fn(); const view = vi.fn(); const manage = vi.fn();
  const memo: SidebarConfig = { kind: "memos", email: base.email, settings: base.settings, tags: [], tag: null,
    onTag: vi.fn(), onCreate: vi.fn(), memoView: "all", memoTotals: { note: 2, inbox: 1, done: 3, today: 2 },
    memoTags: [{ type: "note", name: "灵感", count: 2 }, { type: "todo", name: "稍后", count: 1 }],
    onMemoTag: vi.fn(), onMemoView: view, onManageMemoTags: manage };
  render(<MobileDirectorySheet sidebar={memo} onClose={close} />);
  const directory = within(screen.getByRole("dialog", { name: "目录" }));
  expect(directory.getByRole("button", { name: "全部随记" })).toHaveTextContent("6");
  await user.click(directory.getByRole("button", { name: "待办标签" }));
  await user.click(directory.getByRole("button", { name: "管理待办标签" }));
  expect(manage).toHaveBeenCalledWith("todo"); expect(close).not.toHaveBeenCalled();
  await user.click(directory.getByRole("button", { name: "筛选随记标签 稍后" }));
  expect(memo.onMemoTag).toHaveBeenCalledWith("稍后", "todo"); expect(close).toHaveBeenCalledOnce();
});

it("focuses the close button first and keeps Shift+Tab inside the sheet, skipping the backdrop", async () => {
  const user = userEvent.setup();
  render(<MobileDirectorySheet sidebar={base} onClose={vi.fn()} />);
  const dialog = screen.getByRole("dialog", { name: "目录" });
  expect(within(dialog).getByRole("button", { name: "关闭目录" })).toHaveFocus();
  await user.tab({ shift: true });
  expect(dialog).toContainElement(document.activeElement as HTMLElement);
  expect(screen.getByRole("button", { name: "关闭目录遮罩" })).not.toHaveFocus();
  expect(within(dialog).getByRole("button", { name: "关闭目录" })).not.toHaveFocus();
});

it("closes when the backdrop is clicked", async () => {
  const close = vi.fn();
  render(<MobileDirectorySheet sidebar={base} onClose={close} />);
  await userEvent.setup().click(screen.getByRole("button", { name: "关闭目录遮罩" }));
  expect(close).toHaveBeenCalledOnce();
});

it("returns focus to an external overlay instead of a removed directory", async () => {
  const { Modal } = await import("@/components/modal");
  function Harness() {
    const [open, setOpen] = useState(true); const [importing, setImporting] = useState(false);
    return <>{open && <MobileDirectorySheet sidebar={{ ...base, onImport: () => setImporting(true) }} onClose={() => setOpen(false)} />}
      {importing && <Modal labelledBy="import-title" onEscape={() => setImporting(false)} className="fixed inset-0"><h2 id="import-title">导入书签</h2><button>选择文件</button></Modal>}</>;
  }
  render(<Harness />);
  await userEvent.setup().click(within(screen.getByRole("dialog", { name: "目录" })).getByRole("button", { name: "导入书签" }));
  expect(screen.queryByRole("dialog", { name: "目录" })).not.toBeInTheDocument();
  expect(screen.getByRole("dialog", { name: "导入书签" })).toContainElement(document.activeElement as HTMLElement);
});
