import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { TagInput, type TagInputProps } from "./tag-input";

function ControlledTagInput(
  props: Omit<TagInputProps, "tags" | "onChange"> & { initialTags?: string[] },
) {
  const { initialTags = [], ...rest } = props;
  const [tags, setTags] = useState<string[]>(initialTags);
  return <TagInput tags={tags} onChange={setTags} {...rest} />;
}

describe("TagInput", () => {
  it.each(["pointer", "keyboard"])("commits a suggestion instead of its prefix with %s", async mode => {
    const user = userEvent.setup();
    render(<ControlledTagInput commitOnBlur suggestions={["阅读"]} />);
    await user.type(screen.getByRole("textbox"), "阅");
    if (mode === "pointer") await user.click(screen.getByRole("button", { name: "阅读" }));
    else {
      await user.tab();
      await user.keyboard("{Enter}");
    }
    expect(screen.getByRole("button", { name: "移除标签 阅读" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "移除标签 阅" })).toBeNull();
    expect(screen.getByRole("textbox")).toHaveValue("");
  });

  it("adds tags on Enter, English comma, and Chinese comma, and deduplicates", async () => {
    const user = userEvent.setup();
    render(<ControlledTagInput id="tags" />);
    const input = screen.getByRole("textbox");

    await user.type(input, "设计{Enter}");
    expect(screen.getByRole("button", { name: "移除标签 设计" })).toBeInTheDocument();
    expect(input).toHaveValue("");

    await user.type(input, "工具,");
    expect(screen.getByRole("button", { name: "移除标签 工具" })).toBeInTheDocument();
    expect(input).toHaveValue("");

    fireEvent.change(input, { target: { value: "前端" } });
    fireEvent.keyDown(input, { key: "，" });
    expect(screen.getByRole("button", { name: "移除标签 前端" })).toBeInTheDocument();
    expect(input).toHaveValue("");

    // Duplicate tag clears draft without duplicating
    await user.type(input, "设计{Enter}");
    expect(screen.getAllByRole("button", { name: "移除标签 设计" })).toHaveLength(1);
    expect(input).toHaveValue("");
  });

  it("ignores Enter and comma during IME composition", () => {
    const onChange = vi.fn();
    render(<TagInput tags={[]} onChange={onChange} />);
    const input = screen.getByRole("textbox");

    fireEvent.change(input, { target: { value: "sheji" } });
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    fireEvent.keyDown(input, { key: "Enter", keyCode: 229 });
    fireEvent.keyDown(input, { key: ",", isComposing: true });

    expect(onChange).not.toHaveBeenCalled();
    expect(input).toHaveValue("sheji");
  });

  it("removes the last tag on Backspace when input is empty and via remove button", async () => {
    const user = userEvent.setup();
    render(<ControlledTagInput initialTags={["设计", "工具", "阅读"]} />);
    const input = screen.getByRole("textbox");

    await user.click(input);
    await user.keyboard("{Backspace}");
    expect(screen.queryByRole("button", { name: "移除标签 阅读" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "移除标签 工具" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "移除标签 设计" }));
    expect(screen.queryByRole("button", { name: "移除标签 设计" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "移除标签 工具" })).toBeInTheDocument();
  });

  it("enforces maxTags=8 limit and disables input when reached", async () => {
    const user = userEvent.setup();
    const sevenTags = ["t1", "t2", "t3", "t4", "t5", "t6", "t7"];
    render(
      <ControlledTagInput
        initialTags={sevenTags}
        suggestions={["t8", "t9"]}
      />,
    );
    const input = screen.getByRole("textbox");
    expect(input).toBeEnabled();

    await user.type(input, "t8{Enter}");
    expect(screen.getByRole("button", { name: "移除标签 t8" })).toBeInTheDocument();
    expect(input).toBeDisabled();
    expect(screen.queryByRole("button", { name: /t9/ })).not.toBeInTheDocument();

    // Removing one re-enables input and suggestions
    await user.click(screen.getByRole("button", { name: "移除标签 t8" }));
    expect(input).toBeEnabled();
    expect(screen.getByRole("button", { name: /t9/ })).toBeInTheDocument();
  });

  it("filters suggestions by selected tags and query, capping at 8, and adds on click", async () => {
    const user = userEvent.setup();
    const suggestions = [
      "已选",
      "前端",
      "前端架构",
      "后端",
      "设计",
      "产品",
      "测试",
      "运维",
      "数据库",
      "算法",
    ];
    render(<ControlledTagInput initialTags={["已选"]} suggestions={suggestions} />);

    // "已选" filtered out; remaining 9 capped at 8
    expect(screen.queryByRole("button", { name: "已选" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "数据库" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "算法" })).not.toBeInTheDocument();

    const input = screen.getByRole("textbox");
    await user.type(input, "前端");
    expect(screen.getByRole("button", { name: "前端" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "前端架构" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "后端" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "前端架构" }));
    expect(screen.getByRole("button", { name: "移除标签 前端架构" })).toBeInTheDocument();
    expect(input).toHaveValue("");
  });

  it("supports commitOnBlur, showAddButton, and onDraftChange", async () => {
    const user = userEvent.setup();
    const onDraftChange = vi.fn();
    render(
      <ControlledTagInput
        commitOnBlur
        showAddButton
        onDraftChange={onDraftChange}
      />,
    );
    const input = screen.getByRole("textbox");
    const addBtn = screen.getByRole("button", { name: "添加" });
    expect(addBtn).toBeDisabled();

    await user.type(input, "草稿");
    expect(onDraftChange).toHaveBeenLastCalledWith("草稿");
    expect(addBtn).toBeEnabled();

    await user.click(addBtn);
    expect(screen.getByRole("button", { name: "移除标签 草稿" })).toBeInTheDocument();
    expect(onDraftChange).toHaveBeenLastCalledWith("");

    await user.type(input, "失焦标签");
    fireEvent.blur(input);
    expect(screen.getByRole("button", { name: "移除标签 失焦标签" })).toBeInTheDocument();
  });
});
