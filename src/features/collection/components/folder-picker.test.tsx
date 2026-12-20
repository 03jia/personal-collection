import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Modal } from "@/components/modal";
import { FolderPicker } from "./folder-picker";

const folders = [
  { id: "design", name: "设计", parentId: null, position: 0, count: 0 },
  { id: "project", name: "项目", parentId: null, position: 1, count: 0 },
  { id: "nested-design", name: "设计", parentId: "project", position: 0, count: 0 },
];

describe("FolderPicker", () => {
  it("shows the absolute path of the selected folder", () => {
    render(<FolderPicker folders={folders} value="nested-design" onChange={vi.fn()} />);

    expect(screen.getByRole("button", { name: "选择文件夹" })).toHaveTextContent("项目 / 设计");
  });

  it("renders a collapsed tree by default and expands/collapses children on toggle", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<FolderPicker folders={folders} value={null} onChange={onChange} />);

    await user.click(screen.getByRole("button", { name: "选择文件夹" }));
    const dialog = screen.getByRole("dialog", { name: "选择文件夹" });

    expect(within(dialog).getAllByText("设计")).toHaveLength(1);
    const toggle = within(dialog).getByRole("button", { name: "展开 项目" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    await user.click(toggle);
    expect(onChange).not.toHaveBeenCalled();
    expect(within(dialog).getByRole("button", { name: "收起 项目" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(within(dialog).getAllByText("设计")).toHaveLength(2);

    await user.click(within(dialog).getByRole("button", { name: "收起 项目" }));
    expect(within(dialog).getAllByText("设计")).toHaveLength(1);
  });

  it("auto-expands ancestors when a nested folder is already selected", async () => {
    const user = userEvent.setup();
    render(<FolderPicker folders={folders} value="nested-design" onChange={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "选择文件夹" }));
    const dialog = screen.getByRole("dialog", { name: "选择文件夹" });

    expect(within(dialog).getByRole("button", { name: "收起 项目" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(within(dialog).getAllByText("设计")).toHaveLength(2);
  });

  it("filters folders by full path in flat search mode", async () => {
    const user = userEvent.setup();
    render(<FolderPicker folders={folders} value={null} onChange={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "选择文件夹" }));
    await user.type(screen.getByRole("textbox", { name: "搜索文件夹" }), "项目 / 设计");

    const dialog = screen.getByRole("dialog", { name: "选择文件夹" });
    expect(within(dialog).queryByText("项目", { selector: "span.block" })).not.toBeInTheDocument();
    expect(within(dialog).getByText("项目 / 设计")).toBeInTheDocument();
  });

  it("returns the chosen folder and closes the dialog", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<FolderPicker folders={folders} value={null} onChange={onChange} />);

    await user.click(screen.getByRole("button", { name: "选择文件夹" }));
    await user.type(screen.getByRole("textbox", { name: "搜索文件夹" }), "项目 / 设计");
    await user.click(screen.getByRole("button", { name: /设计\s*项目 \/ 设计/ }));

    expect(onChange).toHaveBeenCalledWith("nested-design");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("returns null for the unfiled option", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<FolderPicker folders={folders} value="design" onChange={onChange} />);

    await user.click(screen.getByRole("button", { name: "选择文件夹" }));
    await user.click(screen.getByRole("button", { name: "未分类" }));

    expect(onChange).toHaveBeenCalledWith(null);
  });

  it("closes on Escape without closing the parent dialog and clears the keyword", async () => {
    const user = userEvent.setup();
    const onParentEscape = vi.fn();

    render(
      <Modal labelledBy="parent-title" onEscape={onParentEscape}>
        <h2 id="parent-title">父层</h2>
        <FolderPicker folders={folders} value={null} onChange={vi.fn()} />
      </Modal>,
    );
    await user.click(screen.getByRole("button", { name: "选择文件夹" }));
    await user.type(screen.getByRole("textbox", { name: "搜索文件夹" }), "设计");
    await user.keyboard("{Escape}");

    expect(
      screen.queryByRole("dialog", { name: "选择文件夹" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "父层" })).toBeInTheDocument();
    expect(onParentEscape).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "选择文件夹" }));
    expect(screen.getByRole("textbox", { name: "搜索文件夹" })).toHaveValue("");
  });
});
