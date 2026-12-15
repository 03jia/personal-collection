import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { MarkdownEditor } from "./markdown-editor";

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }),
}));

function Harness({
  initial = "",
  maxLength,
}: {
  initial?: string;
  maxLength?: number;
}) {
  const [value, setValue] = useState(initial);
  return (
    <MarkdownEditor
      id="md-test"
      ariaLabel="正文"
      value={value}
      onChange={setValue}
      maxLength={maxLength}
    />
  );
}

describe("MarkdownEditor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("inserts formatting from toolbar buttons and keeps selection", async () => {
    const user = userEvent.setup();
    render(<Harness initial="你好世界" />);

    const textarea = screen.getByRole("textbox", { name: "正文" }) as HTMLTextAreaElement;
    textarea.focus();
    textarea.setSelectionRange(2, 4);

    await user.click(screen.getByRole("button", { name: "加粗" }));
    expect(textarea).toHaveValue("你好**世界**");
    expect(textarea.selectionStart).toBe(4);
    expect(textarea.selectionEnd).toBe(6);

    await user.click(screen.getByRole("button", { name: "二级标题" }));
    expect(textarea).toHaveValue("## 你好**世界**");
  });

  it("supports Ctrl/Meta + B, I, K shortcuts on desktop", () => {
    render(<Harness initial="hello" />);
    const textarea = screen.getByRole("textbox", { name: "正文" }) as HTMLTextAreaElement;
    textarea.focus();
    textarea.setSelectionRange(0, 5);

    fireEvent.keyDown(textarea, { key: "b", ctrlKey: true });
    expect(textarea).toHaveValue("**hello**");

    fireEvent.keyDown(textarea, { key: "i", metaKey: true });
    expect(textarea).toHaveValue("***hello***");

    textarea.setSelectionRange(0, 0);
    fireEvent.keyDown(textarea, { key: "k", ctrlKey: true });
    expect(textarea).toHaveValue("[链接文字](https://)***hello***");
  });

  it("toggles between edit and Markdown preview and disables format buttons in preview", async () => {
    const user = userEvent.setup();
    render(<Harness initial={"## 标题\n\n**加粗内容**"} />);

    const previewBtn = screen.getByRole("button", { name: "预览 Markdown" });
    await user.click(previewBtn);

    expect(screen.queryByRole("textbox", { name: "正文" })).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "标题" })).toBeInTheDocument();
    expect(screen.getByText("加粗内容").tagName).toBe("STRONG");
    expect(screen.getByRole("button", { name: "加粗" })).toBeDisabled();

    const backBtn = screen.getByRole("button", { name: "切回编辑" });
    expect(backBtn).toHaveAttribute("aria-pressed", "true");
    await user.click(backBtn);

    const textarea = screen.getByRole("textbox", { name: "正文" });
    expect(textarea).toHaveFocus();
  });

  it("selects all text when clicking select-all button", async () => {
    const user = userEvent.setup();
    render(<Harness initial="全部选中的文字" />);

    await user.click(screen.getByRole("button", { name: "全选正文" }));
    const textarea = screen.getByRole("textbox", { name: "正文" }) as HTMLTextAreaElement;
    expect(textarea).toHaveFocus();
    expect(textarea.selectionStart).toBe(0);
    expect(textarea.selectionEnd).toBe("全部选中的文字".length);
  });

  it("replaces text from clipboard with undo action, and falls back to select-all when clipboard is denied", async () => {
    const user = userEvent.setup();
    const readText = vi.fn().mockResolvedValueOnce("剪贴板新内容");
    Object.defineProperty(navigator, "clipboard", {
      value: { readText },
      configurable: true,
    });

    render(<Harness initial="旧内容" />);
    const textarea = screen.getByRole("textbox", { name: "正文" }) as HTMLTextAreaElement;

    await user.click(screen.getByRole("button", { name: "替换粘贴" }));
    await waitFor(() => expect(textarea).toHaveValue("剪贴板新内容"));

    const toastCalls = vi.mocked(toast).mock.calls;
    const undoAction = (toastCalls[0]?.[1] as { action?: { onClick: () => void } } | undefined)?.action;
    expect(undoAction).toBeDefined();
    act(() => undoAction?.onClick());
    expect(textarea).toHaveValue("旧内容");

    readText.mockRejectedValueOnce(new Error("permission denied"));
    await user.click(screen.getByRole("button", { name: "替换粘贴" }));
    await waitFor(() => {
      expect(toast).toHaveBeenLastCalledWith("已全选正文，直接点系统粘贴即可替换");
    });
    expect(textarea).toHaveFocus();
    expect(textarea.selectionStart).toBe(0);
    expect(textarea.selectionEnd).toBe("旧内容".length);
  });

  it("undoes format changes via toolbar button and Ctrl/Meta+Z", async () => {
    const user = userEvent.setup();
    render(<Harness initial="你好世界" />);

    const textarea = screen.getByRole("textbox", { name: "正文" }) as HTMLTextAreaElement;
    const undoBtn = screen.getByRole("button", { name: "撤销" });
    expect(undoBtn).toBeDisabled();

    textarea.focus();
    textarea.setSelectionRange(2, 4);
    await user.click(screen.getByRole("button", { name: "加粗" }));
    expect(textarea).toHaveValue("你好**世界**");
    expect(undoBtn).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "二级标题" }));
    expect(textarea).toHaveValue("## 你好**世界**");

    await user.click(undoBtn);
    expect(textarea).toHaveValue("你好**世界**");

    fireEvent.keyDown(textarea, { key: "z", ctrlKey: true });
    expect(textarea).toHaveValue("你好世界");
    expect(textarea.selectionStart).toBe(2);
    expect(textarea.selectionEnd).toBe(4);
    expect(undoBtn).toBeDisabled();
  });
});
