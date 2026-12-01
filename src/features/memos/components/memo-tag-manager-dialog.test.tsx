import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { MemoTagManagerDialog } from "./memo-tag-manager-dialog";

vi.mock("@/lib/action-feedback", () => ({ notifyFailure: vi.fn() }));

describe("memo tag manager", () => {
  it("keeps a failed rename editable, then saves a trimmed name in the same group", async () => {
    const user = userEvent.setup();
    const onRename = vi.fn().mockResolvedValueOnce({ ok: false, message: "还有待同步笔记，请先同步后重试" })
      .mockResolvedValueOnce({ ok: true, updated: 2 });
    render(<MemoTagManagerDialog type="note" tags={[{ name: "阅读", count: 2 }]} onRename={onRename} onClose={vi.fn()} />);
    expect(screen.getByRole("dialog", { name: "管理笔记标签" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "重命名标签 阅读" }));
    const field = screen.getByLabelText("把标签 阅读 重命名为");
    await user.clear(field);
    await user.type(field, " 学习 {Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("请先同步");
    expect(field).toHaveValue(" 学习 ");
    await user.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(screen.queryByRole("combobox")).not.toBeInTheDocument());
    expect(onRename).toHaveBeenNthCalledWith(1, "阅读", "学习");
    expect(onRename).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("status")).toHaveTextContent("已更新 2 条笔记的标签");
  });

  it("validates blanks locally and explains merging with an existing name", async () => {
    const user = userEvent.setup();
    const onRename = vi.fn();
    render(<MemoTagManagerDialog type="todo" tags={[{ name: "阅读", count: 1 }, { name: "学习", count: 1 }]} onRename={onRename} onClose={vi.fn()} />);
    expect(screen.getByText(/重命名为已有标签时合并/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "重命名标签 阅读" }));
    await user.clear(screen.getByRole("combobox"));
    await user.click(screen.getByRole("button", { name: "保存" }));
    expect(screen.getByRole("alert")).toHaveTextContent("标签名称不能为空");
    expect(onRename).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "删除" })).not.toBeInTheDocument();
  });
});
