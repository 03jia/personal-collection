import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { MemoTagNavMenu } from "./memo-tag-nav-menu";

const tags = [{ type: "note" as const, name: "工作", count: 2 }, { type: "todo" as const, name: "工作", count: 3 }];
describe("memo navigation tag categories", () => {
  it("keeps both category controls visible and browses same-named tags without changing the filter", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn(), onManage = vi.fn();
    render(<MemoTagNavMenu tags={tags} view="all" tag="工作" tagType="todo" onSelect={onSelect} onManage={onManage} />);
    const trigger = screen.getByRole("button", { name: "标签" });
    await user.click(trigger);
    const categories = within(screen.getByRole("group", { name: "标签分类" }));
    expect(categories.getByRole("button", { name: "笔记标签" })).toHaveAttribute("aria-pressed", "false");
    expect(categories.getByRole("button", { name: "待办标签" })).toHaveAttribute("aria-pressed", "true");
    const todos = within(screen.getByRole("group", { name: "待办标签筛选" }));
    expect(todos.getByRole("button", { name: "筛选随记标签 工作" })).toHaveAttribute("aria-pressed", "true");
    await user.click(categories.getByRole("button", { name: "笔记标签" }));
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.queryByRole("group", { name: "待办标签筛选" })).not.toBeInTheDocument();
    const notes = within(screen.getByRole("group", { name: "笔记标签筛选" }));
    expect(notes.getByRole("button", { name: "筛选随记标签 工作" })).toHaveAttribute("aria-pressed", "false");
    await user.click(notes.getByRole("button", { name: "筛选随记标签 工作" }));
    expect(onSelect).toHaveBeenCalledWith("工作", "note");
    await user.click(trigger);
    await user.click(screen.getByRole("button", { name: "管理待办标签" }));
    expect(onManage).toHaveBeenCalledWith("todo");
  });

  it("retains the category row above a long list and supports keyboard switching", async () => {
    const user = userEvent.setup();
    const many = [...Array.from({ length: 20 }, (_, i) => ({ type: "note" as const, name: `笔记${i}`, count: 1 })), ...tags];
    render(<MemoTagNavMenu tag={null} tags={many} view="today" onSelect={vi.fn()} onManage={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "标签" }));
    expect(screen.getAllByRole("button", { name: /^筛选随记标签/ })).toHaveLength(21);
    expect(screen.getByRole("button", { name: "笔记标签" })).toHaveTextContent("21");
    const todo = screen.getByRole("button", { name: "待办标签" });
    expect(todo).toHaveTextContent("1");
    expect(todo).toBeInTheDocument();
    todo.focus();
    await user.keyboard("{Enter}");
    expect(todo).toHaveFocus();
    expect(todo).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "筛选随记标签 工作" })).toBeInTheDocument();
  });

  it("follows a new URL category or view and keeps an empty category discoverable", async () => {
    const props = { tag: null, tags, onSelect: vi.fn(), onManage: vi.fn() };
    const { rerender } = render(<MemoTagNavMenu {...props} view="all" />);
    await userEvent.setup().click(screen.getByRole("button", { name: "标签" }));
    expect(screen.getByRole("group", { name: "笔记标签筛选" })).toBeInTheDocument();
    rerender(<MemoTagNavMenu {...props} view="all" tag="工作" tagType="todo" />);
    expect(screen.getByRole("button", { name: "待办标签" })).toHaveAttribute("aria-pressed", "true");
    rerender(<MemoTagNavMenu {...props} tags={tags.filter((tag) => tag.type === "todo")} view="all" />);
    expect(screen.getByRole("button", { name: "笔记标签" })).toHaveTextContent("0");
    await userEvent.setup().click(screen.getByRole("button", { name: "笔记标签" }));
    expect(screen.getByText("记录笔记时添加标签，方便以后查找。")).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "待办标签" }));
    expect(screen.getByRole("button", { name: "筛选随记标签 工作" })).toBeInTheDocument();
    rerender(<MemoTagNavMenu {...props} view="note" />);
    expect(screen.getByRole("group", { name: "笔记标签筛选" })).toBeInTheDocument();
  });

  it.each(["inbox", "done"] as const)("shows only shared todo tags in %s", async (view) => {
    render(<MemoTagNavMenu tag={null} tags={tags} view={view} onSelect={vi.fn()} onManage={vi.fn()} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "标签" }));
    expect(screen.queryByRole("group", { name: "笔记标签筛选" })).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: "待办标签筛选" })).toBeInTheDocument();
  });
});
