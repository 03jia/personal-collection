import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { MemoTagPicker } from "./memo-tag-picker";

const suggestions = [
  { name: "待办", count: 4 },
  { name: "临时信息", count: 2 },
  { name: "阅读", count: 1 },
];

describe("MemoTagPicker", () => {
  it("renders inline TagInput directly without a collapsible toggle button", () => {
    render(<MemoTagPicker tags={[]} suggestions={suggestions} onChange={vi.fn()} />);

    expect(screen.queryByRole("button", { name: "添加标签" })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "添加随记标签" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "添加" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "待办" })).toBeInTheDocument();
  });

  it("adds trimmed tags with Enter or Add button and reports newly created tags", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onTagCreated = vi.fn();
    render(
      <MemoTagPicker
        tags={[]}
        suggestions={suggestions}
        onChange={onChange}
        onTagCreated={onTagCreated}
      />,
    );

    const input = screen.getByRole("textbox", { name: "添加随记标签" });
    await user.type(input, "  新标签  ");
    await user.keyboard("{Enter}");

    expect(onChange).toHaveBeenLastCalledWith(["新标签"]);
    expect(onTagCreated).toHaveBeenCalledWith("新标签");
    expect(input).toHaveValue("");

    await user.type(input, "另一个");
    await user.click(screen.getByRole("button", { name: "添加" }));
    expect(onChange).toHaveBeenLastCalledWith(["另一个"]);
    expect(onTagCreated).toHaveBeenCalledWith("另一个");
  });

  it("does not add a tag when Enter confirms an input method candidate", async () => {
    const onChange = vi.fn();
    render(<MemoTagPicker tags={[]} suggestions={[]} onChange={onChange} />);

    const input = screen.getByRole("textbox", { name: "添加随记标签" });
    await userEvent.setup().type(input, "待办");
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });

    expect(onChange).not.toHaveBeenCalled();
  });

  it.each([",", "，"])("adds on %s separator", async (comma) => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<MemoTagPicker tags={[]} suggestions={suggestions} onChange={onChange} />);

    const input = screen.getByRole("textbox", { name: "添加随记标签" });
    await user.type(input, `临时信息${comma}`);
    expect(onChange).toHaveBeenLastCalledWith(["临时信息"]);
  });

  it("removes selected tags, filters suggestions, and caps suggestions at eight", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <MemoTagPicker
        tags={["待办"]}
        suggestions={Array.from({ length: 10 }, (_, index) => ({ name: `建议${index}`, count: 1 }))}
        onChange={onChange}
      />,
    );

    expect(screen.getAllByRole("button", { name: /^建议/ })).toHaveLength(8);
    await user.click(screen.getByRole("button", { name: "移除标签 待办" }));
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it("disables input at the eight-tag limit and re-enables after removing one", async () => {
    function Picker() {
      const [tags, setTags] = useState(["待办", ...Array.from({ length: 7 }, (_, i) => `标签${i}`)]);
      return <MemoTagPicker tags={tags} suggestions={suggestions} onChange={setTags} />;
    }
    const user = userEvent.setup();
    render(<Picker />);

    expect(screen.getByRole("textbox", { name: "添加随记标签" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "阅读" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "移除标签 待办" }));
    expect(screen.getByRole("textbox", { name: "添加随记标签" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "阅读" }));
    expect(screen.getByRole("button", { name: "移除标签 阅读" })).toBeInTheDocument();
  });

  it("renders draft status hint only when draftHintId or storageStatus is provided", () => {
    const { rerender } = render(<MemoTagPicker tags={[]} suggestions={[]} onChange={vi.fn()} />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    rerender(
      <MemoTagPicker
        tags={[]}
        suggestions={[]}
        onChange={vi.fn()}
        draftHintId="draft-hint"
        storageStatus="restored"
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("已恢复此设备上的草稿");
  });
});
