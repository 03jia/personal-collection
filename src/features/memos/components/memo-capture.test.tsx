import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Memo } from "@/server/db/memos";
import { createMemoAction } from "@/features/memos/actions";
import { MemoCapture } from "./memo-capture";

const memo: Memo = {
  id: "22222222-2222-4222-8222-222222222222",
  userId: "11111111-1111-4111-8111-111111111111",
  body: "测试",
  sourceUrl: null,
  tags: [],
  status: "inbox",
  doneAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

vi.mock("@/features/memos/actions", () => ({
  createMemoAction: vi.fn(async () => ({ ok: true, memo })),
}));

describe("MemoCapture", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("submits on Enter and keeps focus after clearing", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    render(<MemoCapture onSaved={onSaved} />);

    const input = screen.getByRole("textbox", { name: "快速记录随记" });
    await user.type(input, "测试");
    await user.keyboard("{Enter}");

    expect(onSaved).toHaveBeenCalledWith(memo);
    expect(input).toHaveValue("");
    expect(input).toHaveFocus();
  });

  it("uses Shift+Enter for a newline", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    render(<MemoCapture onSaved={onSaved} />);
    const input = screen.getByRole("textbox", { name: "快速记录随记" });

    await user.type(input, "第一行");
    await user.keyboard("{Shift>}{Enter}{/Shift}");
    await user.type(input, "第二行");

    expect(onSaved).not.toHaveBeenCalled();
    expect(input).toHaveValue("第一行\n第二行");
  });

  it("saves using the visible button and disables it for an empty draft", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    render(<MemoCapture onSaved={onSaved} />);
    const save = screen.getByRole("button", { name: "记下" });
    expect(save).toBeDisabled();

    await user.type(screen.getByRole("textbox", { name: "快速记录随记" }), "用按钮记录");
    await user.click(save);

    expect(createMemoAction).toHaveBeenCalledWith({ body: "用按钮记录", tags: [] });
    expect(onSaved).toHaveBeenCalledWith(memo);
    expect(save).toBeDisabled();
  });

  it("does not submit while an input method is composing", async () => {
    const onSaved = vi.fn();
    render(<MemoCapture onSaved={onSaved} />);
    const input = screen.getByRole("textbox", { name: "快速记录随记" });
    await userEvent.setup().type(input, "测试");

    fireEvent.keyDown(input, { key: "Enter", isComposing: true });

    expect(onSaved).not.toHaveBeenCalled();
  });

  it("only submits once while the first request is pending", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    const action = vi.mocked(createMemoAction);
    action.mockReturnValueOnce(new Promise(() => {}) as never);
    render(<MemoCapture onSaved={onSaved} />);
    const input = screen.getByRole("textbox", { name: "快速记录随记" });
    await user.type(input, "测试");
    await user.keyboard("{Enter}{Enter}{Enter}");

    expect(action).toHaveBeenCalledTimes(1);
    expect(input).toBeDisabled();
  });

  it("keeps Enter in the tag field local, saves selected tags with the memo, and clears them on success", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    const onTagCreated = vi.fn();
    const action = vi.mocked(createMemoAction);
    action.mockResolvedValueOnce({ ok: true, memo: { ...memo, tags: ["临时信息", "待办"] } });
    render(
      <MemoCapture
        onSaved={onSaved}
        tagSuggestions={[{ name: "待办", count: 3 }]}
        onTagCreated={onTagCreated}
      />,
    );

    await user.click(screen.getByRole("button", { name: "+ 标签" }));
    const tagInput = screen.getByRole("textbox", { name: "添加随记标签" });
    await user.type(tagInput, "临时信息");
    await user.keyboard("{Enter}");
    expect(action).not.toHaveBeenCalled();
    expect(onTagCreated).toHaveBeenCalledWith("临时信息");
    expect(screen.queryByRole("textbox", { name: "添加随记标签" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "移除标签 临时信息" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "+ 标签" }));
    await user.click(screen.getByRole("button", { name: "+ 待办" }));
    const bodyInput = screen.getByRole("textbox", { name: "快速记录随记" });
    await user.type(bodyInput, "周一交水费");
    await user.keyboard("{Enter}");

    expect(action).toHaveBeenCalledWith({ body: "周一交水费", tags: ["临时信息", "待办"] });
    expect(onSaved).toHaveBeenCalledWith({ ...memo, tags: ["临时信息", "待办"] });
    expect(bodyInput).toHaveValue("");
    expect(bodyInput).toHaveFocus();
    expect(screen.queryByRole("button", { name: "移除标签 临时信息" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "移除标签 待办" })).not.toBeInTheDocument();
  });

  it("keeps the body and tags when saving fails", async () => {
    const user = userEvent.setup();
    const action = vi.mocked(createMemoAction);
    action.mockResolvedValueOnce({ ok: false, message: "请稍后重试" });
    render(<MemoCapture onSaved={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "+ 标签" }));
    await user.type(screen.getByRole("textbox", { name: "添加随记标签" }), "待办{Enter}");
    const bodyInput = screen.getByRole("textbox", { name: "快速记录随记" });
    await user.type(bodyInput, "周一交水费{Enter}");

    expect(bodyInput).toHaveValue("周一交水费");
    expect(screen.getByRole("button", { name: "移除标签 待办" })).toBeInTheDocument();
    expect(bodyInput).toHaveFocus();
  });
});
