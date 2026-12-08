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
  it("opens and reopens without focusing the input or forcing focus there after a pointer selection", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<MemoTagPicker tags={[]} suggestions={suggestions} onChange={onChange} />);
    const trigger = screen.getByRole("button", { name: "添加标签" });
    await user.click(trigger);
    const input = screen.getByRole("textbox", { name: "添加随记标签" });
    expect(trigger).toHaveFocus();
    expect(input).not.toHaveFocus();
    await user.click(screen.getByRole("button", { name: "选择标签 待办" }));
    expect(onChange).toHaveBeenCalledWith(["待办"]);
    expect(trigger).toHaveFocus();
    expect(input).not.toHaveFocus();
    await user.click(screen.getByRole("button", { name: "完成标签选择" }));
    expect(trigger).toHaveFocus();
    await user.click(trigger);
    expect(trigger).toHaveFocus();
    expect(screen.getByRole("textbox", { name: "添加随记标签" })).not.toHaveFocus();
  });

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

    await user.click(screen.getByRole("button", { name: "添加标签" }));
    const input = screen.getByRole("textbox", { name: "添加随记标签" });
    await user.type(input, "  新标签  ");
    await user.keyboard("{Enter}");

    expect(onChange).toHaveBeenLastCalledWith(["新标签"]);
    expect(onTagCreated).toHaveBeenCalledWith("新标签");
    expect(input).toBeInTheDocument();
    expect(input).toHaveValue("");
    expect(input).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "完成标签选择" }));
    expect(screen.queryByRole("textbox", { name: "添加随记标签" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "添加标签" })).toHaveFocus();
  });

  it("does not add a tag when Enter confirms an input method candidate", async () => {
    const onChange = vi.fn();
    render(<MemoTagPicker tags={[]} suggestions={[]} onChange={onChange} />);

    await userEvent.setup().click(screen.getByRole("button", { name: "添加标签" }));
    const input = screen.getByRole("textbox", { name: "添加随记标签" });
    await userEvent.setup().type(input, "待办");
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });

    expect(onChange).not.toHaveBeenCalled();
  });

  it.each([",", "，"])("adds on %s and closes on blur without creating an unconfirmed draft", async (comma) => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<MemoTagPicker tags={[]} suggestions={suggestions} onChange={onChange} />);

    await user.click(screen.getByRole("button", { name: "添加标签" }));
    const input = screen.getByRole("textbox", { name: "添加随记标签" });
    await user.type(input, `临时信息${comma}`);
    expect(onChange).toHaveBeenLastCalledWith(["临时信息"]);
    expect(input).toHaveFocus();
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

    await user.click(screen.getByRole("button", { name: "添加标签" }));
    expect(screen.getAllByRole("button", { name: /^选择标签 建议/ })).toHaveLength(8);
    await user.click(screen.getByRole("button", { name: "移除标签 待办" }));
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it("keeps the picker open while tabbing to and selecting an internal suggestion", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<MemoTagPicker tags={[]} suggestions={suggestions} onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: "添加标签" }));
    const input = screen.getByRole("textbox", { name: "添加随记标签" });
    await user.type(input, "阅读");
    await user.tab();
    expect(screen.getByRole("button", { name: "选择标签 阅读" })).toHaveFocus();
    expect(input).toHaveValue("阅读");
    await user.keyboard("{Enter}");
    expect(onChange).toHaveBeenCalledWith(["阅读"]);
    expect(screen.getByRole("button", { name: "选择标签 阅读" })).toHaveFocus();
    expect(input).not.toHaveFocus();
    expect(input).toHaveValue("");
  });

  it("closes and clears an unconfirmed draft when focus leaves without a related target", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<MemoTagPicker tags={[]} suggestions={suggestions} onChange={onChange} />);
    const trigger = screen.getByRole("button", { name: "添加标签" });
    await user.click(trigger);
    const input = screen.getByRole("textbox", { name: "添加随记标签" });
    await user.type(input, "未确认");
    fireEvent.blur(input, { relatedTarget: null });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("textbox", { name: "添加随记标签" })).not.toBeInTheDocument();
    await user.click(trigger);
    expect(screen.getByRole("textbox", { name: "添加随记标签" })).toHaveValue("");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("filters suggestions and marks selected tags without hiding them", async () => {
    const user = userEvent.setup();
    render(
      <MemoTagPicker
        tags={["待办"]}
        suggestions={suggestions}
        onChange={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "添加标签" }));
    expect(screen.getByRole("button", { name: "选择标签 待办" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "选择标签 临时信息" })).toBeInTheDocument();

    await user.type(screen.getByRole("textbox", { name: "添加随记标签" }), "阅读");
    expect(screen.getByRole("button", { name: "选择标签 阅读" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "选择标签 临时信息" })).not.toBeInTheDocument();
  });

  it("adds an existing suggestion and prevents adding beyond eight tags", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { rerender } = render(
      <MemoTagPicker tags={[]} suggestions={suggestions} onChange={onChange} />,
    );

    await user.click(screen.getByRole("button", { name: "添加标签" }));
    await user.click(screen.getByRole("button", { name: "选择标签 待办" }));
    expect(onChange).toHaveBeenLastCalledWith(["待办"]);
    expect(screen.getByRole("textbox", { name: "添加随记标签" })).toBeInTheDocument();

    rerender(
      <MemoTagPicker
        tags={Array.from({ length: 8 }, (_, index) => `标签${index + 1}`)}
        suggestions={suggestions}
        onChange={onChange}
      />,
    );
    expect(screen.getByRole("textbox", { name: "添加随记标签" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "选择标签 待办" })).toBeDisabled();
    expect(screen.getByText("已选满 8 个，移除一个后可继续添加。")).toBeInTheDocument();
  });

  it("keeps the picker open while keyboard focus moves to a suggestion", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<MemoTagPicker tags={[]} suggestions={suggestions} onChange={onChange} />);

    await user.click(screen.getByRole("button", { name: "添加标签" }));
    const input = screen.getByRole("textbox", { name: "添加随记标签" });
    expect(screen.getByRole("button", { name: "添加标签" })).toHaveFocus();
    await user.tab();
    expect(input).toHaveFocus();
    await user.tab();

    const suggestion = screen.getByRole("button", { name: "选择标签 待办" });
    expect(suggestion).toHaveFocus();
    expect(input).toBeInTheDocument();
    await user.keyboard("{Enter}");

    expect(onChange).toHaveBeenCalledWith(["待办"]);
    expect(suggestion).toHaveFocus();
    expect(input).not.toHaveFocus();
    expect(input).toBeInTheDocument();
  });

  it("does not add duplicate tags", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<MemoTagPicker tags={["待办"]} suggestions={suggestions} onChange={onChange} />);

    await user.click(screen.getByRole("button", { name: "添加标签" }));
    await user.type(screen.getByRole("textbox", { name: "添加随记标签" }), "待办{Enter}");

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText("这个标签已经选好了。")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "移除标签 待办" })).toBeInTheDocument();
  });

  it("selects several existing tags continuously and allows deselecting one", async () => {
    function Picker() {
      const [tags, setTags] = useState<string[]>([]);
      return <MemoTagPicker tags={tags} suggestions={suggestions} onChange={setTags} />;
    }
    const user = userEvent.setup();
    render(<Picker />);
    await user.click(screen.getByRole("button", { name: "添加标签" }));
    await user.click(screen.getByRole("button", { name: "选择标签 待办" }));
    await user.click(screen.getByRole("button", { name: "选择标签 阅读" }));
    expect(screen.getByRole("button", { name: "选择标签 待办" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "移除标签 阅读" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "选择标签 待办" }));
    expect(screen.queryByRole("button", { name: "移除标签 待办" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "选择标签 阅读" })).toHaveAttribute("aria-pressed", "true");
  });

  it("offers explicit creation and clears an abandoned draft", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<MemoTagPicker tags={[]} suggestions={suggestions} onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: "添加标签" }));
    const input = screen.getByRole("textbox", { name: "添加随记标签" });
    await user.type(input, "想法");
    await user.click(screen.getByRole("button", { name: "创建标签 想法" }));
    expect(onChange).toHaveBeenCalledWith(["想法"]);
    expect(input).toHaveFocus();
    await user.type(input, "不要创建");
    await user.click(screen.getByRole("button", { name: "完成标签选择" }));
    await user.click(screen.getByRole("button", { name: "添加标签" }));
    expect(screen.getByRole("textbox", { name: "添加随记标签" })).toHaveValue("");
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("keeps selected options removable at the eight-tag limit", async () => {
    function Picker() {
      const [tags, setTags] = useState(["待办", ...Array.from({ length: 7 }, (_, i) => `标签${i}`)]);
      return <MemoTagPicker tags={tags} suggestions={suggestions} onChange={setTags} />;
    }
    const user = userEvent.setup();
    render(<Picker />);
    await user.click(screen.getByRole("button", { name: "添加标签" }));
    expect(screen.getByRole("button", { name: "选择标签 阅读" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "选择标签 待办" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "选择标签 待办" }));
    expect(screen.getByRole("textbox", { name: "添加随记标签" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "选择标签 阅读" }));
    expect(screen.getByRole("button", { name: "移除标签 阅读" })).toBeInTheDocument();
  });

  it("uses distinct panel controls for capture and edit instances", async () => {
    const user = userEvent.setup();
    render(<><MemoTagPicker tags={[]} suggestions={[]} onChange={vi.fn()} /><MemoTagPicker tags={[]} suggestions={[]} onChange={vi.fn()} /></>);
    const triggers = screen.getAllByRole("button", { name: "添加标签" });
    expect(triggers[0].getAttribute("aria-controls")).toBeTruthy();
    expect(triggers[0].getAttribute("aria-controls")).not.toBe(triggers[1].getAttribute("aria-controls"));
    await user.click(triggers[0]);
    expect(document.getElementById(triggers[0].getAttribute("aria-controls")!)).toHaveAccessibleName("选择随记标签");
  });
});
