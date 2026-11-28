import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { MemoTagPicker } from "./memo-tag-picker";

const suggestions = [
  { name: "待办", count: 4 },
  { name: "临时信息", count: 2 },
  { name: "阅读", count: 1 },
];

describe("MemoTagPicker", () => {
  it("adds trimmed tags with Enter and reports new tags", async () => {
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

    await user.click(screen.getByRole("button", { name: "+ 标签" }));
    const input = screen.getByRole("textbox", { name: "添加随记标签" });
    await user.type(input, "  新标签  ");
    await user.keyboard("{Enter}");

    expect(onChange).toHaveBeenLastCalledWith(["新标签"]);
    expect(onTagCreated).toHaveBeenCalledWith("新标签");
    expect(screen.queryByRole("textbox", { name: "添加随记标签" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "+ 标签" })).toHaveFocus();
  });

  it("does not add a tag when Enter confirms an input method candidate", async () => {
    const onChange = vi.fn();
    render(<MemoTagPicker tags={[]} suggestions={[]} onChange={onChange} />);

    await userEvent.setup().click(screen.getByRole("button", { name: "+ 标签" }));
    const input = screen.getByRole("textbox", { name: "添加随记标签" });
    await userEvent.setup().type(input, "待办");
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });

    expect(onChange).not.toHaveBeenCalled();
  });

  it("adds on comma, then closes on blur without creating a draft", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<MemoTagPicker tags={[]} suggestions={suggestions} onChange={onChange} />);

    await user.click(screen.getByRole("button", { name: "+ 标签" }));
    const input = screen.getByRole("textbox", { name: "添加随记标签" });
    await user.type(input, "临时信息,");
    expect(onChange).toHaveBeenLastCalledWith(["临时信息"]);
    expect(screen.queryByRole("textbox", { name: "添加随记标签" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "+ 标签" }));
    const draftInput = screen.getByRole("textbox", { name: "添加随记标签" });
    await user.type(draftInput, "未完成");
    fireEvent.blur(draftInput, { relatedTarget: document.body });

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("textbox", { name: "添加随记标签" })).not.toBeInTheDocument();
  });

  it("removes selected tags and limits suggestions to eight", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <MemoTagPicker
        tags={["待办"]}
        suggestions={Array.from({ length: 10 }, (_, index) => ({ name: `建议${index}`, count: 1 }))}
        onChange={onChange}
      />,
    );

    await user.click(screen.getByRole("button", { name: "+ 标签" }));
    expect(screen.getAllByRole("button", { name: /^\+ 建议/ })).toHaveLength(8);
    await user.click(screen.getByRole("button", { name: "移除标签 待办" }));
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it("filters suggestions and omits selected tags", async () => {
    const user = userEvent.setup();
    render(
      <MemoTagPicker
        tags={["待办"]}
        suggestions={suggestions}
        onChange={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "+ 标签" }));
    expect(screen.queryByRole("button", { name: "+ 待办" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "+ 临时信息" })).toBeInTheDocument();

    await user.type(screen.getByRole("textbox", { name: "添加随记标签" }), "阅读");
    expect(screen.getByRole("button", { name: "+ 阅读" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "+ 临时信息" })).not.toBeInTheDocument();
  });

  it("adds an existing suggestion and prevents adding beyond eight tags", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { rerender } = render(
      <MemoTagPicker tags={[]} suggestions={suggestions} onChange={onChange} />,
    );

    await user.click(screen.getByRole("button", { name: "+ 标签" }));
    await user.click(screen.getByRole("button", { name: "+ 待办" }));
    expect(onChange).toHaveBeenLastCalledWith(["待办"]);
    expect(screen.queryByRole("textbox", { name: "添加随记标签" })).not.toBeInTheDocument();

    rerender(
      <MemoTagPicker
        tags={Array.from({ length: 8 }, (_, index) => `标签${index + 1}`)}
        suggestions={suggestions}
        onChange={onChange}
      />,
    );
    await user.click(screen.getByRole("button", { name: "+ 标签" }));
    expect(screen.getByRole("textbox", { name: "添加随记标签" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "+ 待办" })).not.toBeInTheDocument();
  });

  it("keeps the picker open while keyboard focus moves to a suggestion", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<MemoTagPicker tags={[]} suggestions={suggestions} onChange={onChange} />);

    await user.click(screen.getByRole("button", { name: "+ 标签" }));
    const input = screen.getByRole("textbox", { name: "添加随记标签" });
    expect(input).toHaveFocus();
    await user.tab();

    const suggestion = screen.getByRole("button", { name: "+ 待办" });
    expect(suggestion).toHaveFocus();
    expect(input).toBeInTheDocument();
    await user.keyboard("{Enter}");

    expect(onChange).toHaveBeenCalledWith(["待办"]);
    expect(screen.queryByRole("textbox", { name: "添加随记标签" })).not.toBeInTheDocument();
  });

  it("does not add duplicate tags", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<MemoTagPicker tags={["待办"]} suggestions={suggestions} onChange={onChange} />);

    await user.click(screen.getByRole("button", { name: "+ 标签" }));
    await user.type(screen.getByRole("textbox", { name: "添加随记标签" }), "待办{Enter}");

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "移除标签 待办" })).toBeInTheDocument();
  });
});
