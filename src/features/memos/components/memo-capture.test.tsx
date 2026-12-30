import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { generateTitleAction } from "@/features/settings/actions";
import { notifyFailure } from "@/lib/action-feedback";
import type { Memo } from "@/server/db/memos";
import type { ActionResult } from "../actions";
import type { LocalMemoInput } from "../local-outbox";
import { NoteCapture } from "./note-capture";
import { TodoCapture } from "./todo-capture";
import { MemoComposeDialog } from "./memo-compose-dialog";

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/lib/action-feedback", () => ({ notifyFailure: vi.fn() }));
vi.mock("@/features/settings/actions", () => ({ generateTitleAction: vi.fn() }));

const memo: Memo = {
  id: "22222222-2222-4222-8222-222222222222",
  userId: "11111111-1111-4111-8111-111111111111",
  title: null,
  body: "测试",
  sourceUrl: null,
  tags: [],
  status: "inbox",
  doneAt: null,
  pinnedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const saveLocal = vi.fn<(input: LocalMemoInput) => Promise<ActionResult<{ memo: Memo }>>>();

it("does not close a new entry when the previous one finishes saving", async () => {
  localStorage.clear();
  const user = userEvent.setup();
  const onClose = vi.fn();
  let finish!: (result: ActionResult<{ memo: Memo }>) => void;
  const save = vi.fn(() => new Promise<ActionResult<{ memo: Memo }>>(resolve => { finish = resolve; }));
  const props = { userId: memo.userId, switchable: true, onEntryChange: vi.fn(), saveLocal: save,
    noteSuggestions: [], todoSuggestions: [], onTagCreated: vi.fn(), onClose };
  const view = render(<MemoComposeDialog {...props} entry="note" />);
  await user.type(screen.getByLabelText("笔记正文"), "先保存笔记");
  await user.click(screen.getByRole("button", { name: "保存笔记" }));
  view.rerender(<MemoComposeDialog {...props} entry="inbox" />);
  const todo = screen.getByLabelText("待办事项");
  await user.type(todo, "继续写待办");
  await act(async () => finish({ ok: true, memo }));
  expect(onClose).not.toHaveBeenCalled();
  expect(todo).toHaveFocus();
  expect(todo).toHaveValue("继续写待办");
  expect(screen.getByLabelText("笔记正文")).toHaveValue("");
  await user.click(screen.getByRole("button", { name: "关闭" }));
  expect(onClose).toHaveBeenCalledTimes(1);
});

describe.each([
  { name: "NoteCapture", Capture: NoteCapture, status: "note", inputName: "笔记正文", saveName: "保存笔记", countName: "笔记字数" },
  { name: "TodoCapture", Capture: TodoCapture, status: "inbox", inputName: "待办事项", saveName: "添加待办", countName: "待办字数" },
] as const)("$name", ({ Capture, status, inputName, saveName, countName }) => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetAllMocks();
    vi.mocked(saveLocal).mockResolvedValue({ ok: true, memo });
  });

  it("creates its own record type without an action checkbox", async () => {
    const user = userEvent.setup();
    render(<Capture userId={memo.userId} saveLocal={saveLocal} />);
    expect(screen.queryByRole("checkbox", { name: "需要行动" })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: inputName })).not.toHaveFocus();
    await user.type(screen.getByRole("textbox", { name: inputName }), "留下内容");
    await user.click(screen.getByRole("button", { name: saveName }));
    expect(saveLocal).toHaveBeenLastCalledWith({ title: null, body: "留下内容", tags: [], status });
  });

  it("restores this entry after remounting and clears its local draft only on successful save", async () => {
    const user = userEvent.setup();
    const first = render(<Capture userId={memo.userId} saveLocal={saveLocal} />);
    await user.type(screen.getByRole("textbox", { name: inputName }), "刷新前的记录");
    await user.type(screen.getByRole("textbox", { name: "添加随记标签" }), "恢复标签{Enter}");
    first.unmount();
    render(<Capture userId={memo.userId} saveLocal={saveLocal} />);
    expect(screen.getByRole("textbox", { name: inputName })).toHaveValue("刷新前的记录");
    expect(screen.getByRole("textbox", { name: inputName })).not.toHaveFocus();
    expect(screen.getByRole("button", { name: "移除标签 恢复标签" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("已恢复此设备上的草稿");
    const key = `pc.memos.draft.v1:${memo.userId}:${status === "note" ? "note" : "todo"}`;
    vi.mocked(saveLocal).mockResolvedValueOnce({ ok: false, message: "请重试" });
    await user.click(screen.getByRole("button", { name: saveName }));
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual({ title: "", body: "刷新前的记录", tags: ["恢复标签"] });
    await user.click(screen.getByRole("button", { name: saveName }));
    expect(localStorage.getItem(key)).toBeNull();
    expect(screen.getByRole("textbox", { name: inputName })).toHaveValue("");
  });

  it("retains the draft and can retry after a rejected local write", async () => {
    vi.mocked(saveLocal).mockRejectedValueOnce(new Error("offline"));
    const user = userEvent.setup();
    render(<Capture userId={memo.userId} saveLocal={saveLocal} />);
    const input = screen.getByRole("textbox", { name: inputName });
    await user.type(input, "失败也要保留");
    await user.click(screen.getByRole("button", { name: saveName }));
    expect(input).toHaveValue("失败也要保留");
    expect(input).not.toHaveFocus();
    await user.click(screen.getByRole("button", { name: saveName }));
    expect(saveLocal).toHaveBeenLastCalledWith({ title: null, body: "失败也要保留", tags: [], status });
    expect(input).toHaveValue("");
  });

  it.each(["{Enter}", "{Shift>}{Enter}{/Shift}"])("uses %s for a newline without submitting", async (key) => {
    const user = userEvent.setup();
    render(<Capture userId={memo.userId} saveLocal={saveLocal} />);
    const input = screen.getByRole("textbox", { name: inputName });

    await user.type(input, "第一行");
    await user.keyboard(key);
    await user.type(input, "第二行");

    expect(saveLocal).not.toHaveBeenCalled();
    expect(input).toHaveValue("第一行\n第二行");
    await user.click(screen.getByRole("button", { name: saveName }));
    expect(saveLocal).toHaveBeenCalledWith({ title: null, body: "第一行\n第二行", tags: [], status });
  });

  it("saves using the visible button and disables it for an empty draft", async () => {
    const user = userEvent.setup();
    render(<Capture userId={memo.userId} saveLocal={saveLocal} />);
    const save = screen.getByRole("button", { name: saveName });
    expect(save).toBeDisabled();

    await user.type(screen.getByRole("textbox", { name: inputName }), "用按钮记录");
    await user.click(save);

    expect(saveLocal).toHaveBeenCalledWith({ title: null, body: "用按钮记录", tags: [], status });
    expect(saveLocal).toHaveBeenCalledTimes(1);
    expect(save).toBeDisabled();
    expect(screen.getByRole("textbox", { name: inputName })).not.toHaveFocus();
  });

  it.each([true, false])("does not steal focus when a pending save finishes (success: %s)", async (ok) => {
    let finish!: (result: ActionResult<{ memo: Memo }>) => void;
    saveLocal.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const user = userEvent.setup();
    render(<><Capture userId={memo.userId} saveLocal={saveLocal} /><button>其他操作</button></>);
    const input = screen.getByRole("textbox", { name: inputName });
    await user.type(input, "等待保存");
    await user.click(screen.getByRole("button", { name: saveName }));
    expect(input).toBeDisabled();
    const other = screen.getByRole("button", { name: "其他操作" });
    await user.click(other);

    await act(async () => { finish(ok ? { ok: true, memo } : { ok: false, message: "请重试" }); });

    expect(other).toHaveFocus();
    expect(input).toBeEnabled();
    expect(input).toHaveValue(ok ? "" : "等待保存");
  });

  it("does not submit while an input method is composing", async () => {
    render(<Capture userId={memo.userId} saveLocal={saveLocal} />);
    const input = screen.getByRole("textbox", { name: inputName });
    await userEvent.setup().type(input, "测试");

    fireEvent.keyDown(input, { key: "Enter", isComposing: true });

    expect(saveLocal).not.toHaveBeenCalled();
  });

  it("only submits once while the local transaction is pending", async () => {
    const user = userEvent.setup();
    const action = vi.mocked(saveLocal);
    action.mockReturnValueOnce(new Promise(() => {}) as never);
    render(<Capture userId={memo.userId} saveLocal={saveLocal} />);
    const input = screen.getByRole("textbox", { name: inputName });
    await user.type(input, "测试");
    const save = screen.getByRole("button", { name: saveName });
    await user.dblClick(save);

    expect(action).toHaveBeenCalledTimes(1);
    expect(save).toBeDisabled();
    expect(input).toBeDisabled();
  });

  it("keeps Enter in the tag field local, saves selected tags with the memo, and clears them on success", async () => {
    const user = userEvent.setup();
    const onTagCreated = vi.fn();
    const action = vi.mocked(saveLocal);
    action.mockResolvedValueOnce({ ok: true, memo: { ...memo, tags: ["临时信息", "待办"] } });
    render(
      <Capture
        userId={memo.userId}
        saveLocal={saveLocal}
        tagSuggestions={[{ name: "待办", count: 3 }]}
        onTagCreated={onTagCreated}
      />,
    );

    const tagInput = screen.getByRole("textbox", { name: "添加随记标签" });
    await user.type(tagInput, "临时信息");
    await user.keyboard("{Enter}");
    expect(action).not.toHaveBeenCalled();
    expect(onTagCreated).toHaveBeenCalledWith("临时信息");
    expect(tagInput).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "移除标签 临时信息" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "待办" }));
    const bodyInput = screen.getByRole("textbox", { name: inputName });
    await user.type(bodyInput, "周一交水费");
    await user.click(screen.getByRole("button", { name: saveName }));

    expect(action).toHaveBeenCalledWith({ title: null, body: "周一交水费", tags: ["临时信息", "待办"], status });
    expect(bodyInput).toHaveValue("");
    expect(bodyInput).not.toHaveFocus();
    expect(screen.queryByRole("button", { name: "移除标签 临时信息" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "移除标签 待办" })).not.toBeInTheDocument();
  });

  it("keeps the body and tags when saving fails", async () => {
    const user = userEvent.setup();
    const action = vi.mocked(saveLocal);
    action.mockResolvedValueOnce({ ok: false, message: "请稍后重试" });
    render(<Capture userId={memo.userId} saveLocal={saveLocal} />);

    await user.type(screen.getByRole("textbox", { name: "添加随记标签" }), "待办{Enter}");
    const bodyInput = screen.getByRole("textbox", { name: inputName });
    await user.type(bodyInput, "周一交水费");
    await user.click(screen.getByRole("button", { name: saveName }));

    expect(action).toHaveBeenCalledTimes(1);
    expect(bodyInput).toHaveValue("周一交水费");
    expect(screen.getByRole("button", { name: "移除标签 待办" })).toBeInTheDocument();
    expect(bodyInput).not.toHaveFocus();
    expect(screen.getByRole("textbox", { name: "添加随记标签" })).toHaveValue("");
    expect(screen.getByRole("button", { name: "移除标签 待办" })).toBeInTheDocument();
  });

  it("shows the draft length and keeps save instructions alongside a recognized source", async () => {
    const user = userEvent.setup();
    render(<Capture userId={memo.userId} saveLocal={saveLocal} />);
    const input = screen.getByRole("textbox", { name: inputName });
    const body = "读 https://example.com/article";
    await user.type(input, body);
    expect(input).toHaveAttribute("maxLength", "5000");
    expect(screen.getByLabelText(countName)).toHaveTextContent(`${body.length} / 5000`);
    expect(screen.getByText("来源：example.com")).toBeInTheDocument();
    expect(input).toHaveAccessibleDescription(/Enter 换行 点击按钮保存/);
  });

  it("clears selected tags after a successful save", async () => {
    const user = userEvent.setup();
    render(<Capture userId={memo.userId} saveLocal={saveLocal} />);

    await user.type(screen.getByRole("textbox", { name: inputName }), "保存后清空已选标签");
    await user.type(screen.getByRole("textbox", { name: "添加随记标签" }), "待办{Enter}");
    expect(screen.getByRole("button", { name: "移除标签 待办" })).toBeInTheDocument();

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: saveName })); });

    expect(saveLocal).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "移除标签 待办" })).not.toBeInTheDocument();
  });

  it("keeps focus stable when the capture is switched back to active", () => {
    const { rerender } = render(<Capture userId={memo.userId} saveLocal={saveLocal} active />);
    const tagInput = screen.getByRole("textbox", { name: "添加随记标签" });

    rerender(<Capture userId={memo.userId} saveLocal={saveLocal} active={false} />);
    tagInput.focus();
    rerender(<Capture userId={memo.userId} saveLocal={saveLocal} active />);
    expect(tagInput).toHaveFocus();
    expect(screen.getByRole("textbox", { name: inputName })).not.toHaveFocus();
  });

  it("saves optional title, blocks short body and extracts title with overwrite confirmation", async () => {
    const user = userEvent.setup();
    render(<Capture userId={memo.userId} saveLocal={saveLocal} />);
    const titleInput = screen.getByRole("textbox", { name: "标题（可选）" });
    const bodyInput = screen.getByRole("textbox", { name: inputName });
    const extractBtn = screen.getByRole("button", { name: "AI 提取" });

    await user.click(extractBtn);
    expect(notifyFailure).toHaveBeenCalledWith({ message: expect.stringContaining("正文内容太短") });
    expect(generateTitleAction).not.toHaveBeenCalled();

    const body = "整理本周技术债与下周发布检查清单";
    await user.type(bodyInput, body);
    let finish!: (value: { ok: true; value: string }) => void;
    vi.mocked(generateTitleAction).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    await user.click(extractBtn);
    expect(generateTitleAction).toHaveBeenCalledWith(memo.userId, { kind: "memo", content: body });
    expect(screen.getByRole("button", { name: "提取中…" })).toBeDisabled();
    expect(titleInput).toBeDisabled();
    expect(screen.getByRole("button", { name: saveName })).toBeDisabled();

    await act(async () => finish({ ok: true, value: "发布检查清单" }));
    expect(titleInput).toHaveValue("发布检查清单");
    expect(toast.success).toHaveBeenCalledWith("已提取标题");

    vi.mocked(generateTitleAction).mockResolvedValueOnce({ ok: true, value: "覆盖后的标题" });
    await user.click(screen.getByRole("button", { name: "AI 提取" }));
    expect(screen.getByRole("dialog", { name: "覆盖当前标题" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(titleInput).toHaveValue("发布检查清单");
    expect(generateTitleAction).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "AI 提取" }));
    await user.click(screen.getByRole("button", { name: "覆盖" }));
    expect(titleInput).toHaveValue("覆盖后的标题");

    await user.click(screen.getByRole("button", { name: saveName }));
    expect(saveLocal).toHaveBeenLastCalledWith({ title: "覆盖后的标题", body, tags: [], status });
  });
});
