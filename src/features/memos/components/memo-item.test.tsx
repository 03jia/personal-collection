import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Memo } from "@/server/db/memos";
import { MemoItem } from "./memo-item";

const memo: Memo = {
  id: "22222222-2222-4222-8222-222222222222",
  userId: "11111111-1111-4111-8111-111111111111",
  body: "周末整理资料\n保留正文换行",
  sourceUrl: "https://example.com/reading",
  tags: ["阅读", "临时信息"],
  status: "inbox",
  doneAt: null,
  pinnedAt: null,
  createdAt: "2026-11-29T01:00:00.000Z",
  updatedAt: "2026-11-29T01:00:00.000Z",
};

function renderMemo(value: Memo = memo) {
  const callbacks = { onPin: vi.fn(), onStatus: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn(), onTag: vi.fn() };
  render(<MemoItem memo={value} activeTag="阅读" {...callbacks} />);
  return callbacks;
}

describe("MemoItem card", () => {
  it.each([
    ["note", "笔记", "notebook-pen"],
    ["inbox", "待办", "list-todo"],
    ["done", "待办", "list-todo"],
  ] as const)("clearly identifies %s by type before the time and sync details", (status, label, icon) => {
    renderMemo({ ...memo, status });
    const badge = document.querySelector(".memo-kind");
    expect(badge).toHaveTextContent(label);
    expect(badge?.querySelector(`.lucide-${icon}`)).not.toBeNull();
    expect(badge?.closest("header")).not.toBeNull();
    expect(badge!.compareDocumentPosition(document.querySelector("time")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("status", { name: "已同步云端" })).toBeInTheDocument();
    if (status === "done") expect(screen.getByText("已完成", { exact: true })).toBeInTheDocument();
  });

  it.each([
    [undefined, "已同步云端", "cloud-check"],
    ["pending", "仅本机保存 · 等待同步", "hard-drive"],
    ["syncing", "本机已保存 · 正在同步", "cloud-upload"],
    ["failed", "本机已保存 · 云端同步失败", "cloud-off"],
  ] as const)("shows the %s sync icon and accessible status above the body", (syncState, label, icon) => {
    render(<MemoItem memo={memo} syncState={syncState} onPin={vi.fn()} onStatus={vi.fn()} onEdit={vi.fn()} onDelete={vi.fn()} onTag={vi.fn()} />);
    const status = screen.getByRole("status", { name: label });
    expect(status.closest("header")).not.toBeNull();
    expect(status.querySelector(`.lucide-${icon}`)).not.toBeNull();
    expect(status.compareDocumentPosition(document.querySelector(".memo-body")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("offers a labelled pin toggle only for notes and exposes its pressed state", async () => {
    const value = { ...memo, status: "note" as const, pinnedAt: "2026-12-01T01:00:00Z" };
    const callbacks = renderMemo(value);
    const pin = screen.getByRole("button", { name: "取消置顶笔记" });
    expect(pin).toHaveAttribute("aria-pressed", "true");
    await pin.focus();
    await userEvent.setup().keyboard("{Enter}");
    expect(callbacks.onPin).toHaveBeenCalledWith(value);
    expect(screen.getByText("笔记", { exact: true })).toBeInTheDocument();
  });

  it.each(["inbox", "done"] as const)("does not offer pinning for %s records", (status) => {
    renderMemo({ ...memo, status });
    expect(screen.queryByRole("button", { name: /置顶笔记/ })).not.toBeInTheDocument();
  });

  it("blocks pinning while a status change is pending", async () => {
    const onPin = vi.fn();
    render(<MemoItem memo={{ ...memo, status: "note" }} onPin={onPin} onStatus={vi.fn()} onEdit={vi.fn()} onDelete={vi.fn()} onTag={vi.fn()} statusPending />);
    const pin = screen.getByRole("button", { name: "置顶笔记" });
    expect(pin).toBeDisabled();
    await userEvent.setup().click(pin);
    expect(onPin).not.toHaveBeenCalled();
  });
  it("keeps notes independent without completion or conversion actions", () => {
    const callbacks = renderMemo({ ...memo, status: "note" });
    expect(screen.getByText("笔记", { exact: true })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "标记已完成" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "加入待办" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "转回待处理" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "置顶笔记" })).toBeInTheDocument();
    expect(callbacks.onStatus).not.toHaveBeenCalled();
    expect(screen.getByText(/保留正文换行/)).toBeInTheDocument();
  });

  it("shows creation time, source and selectable tags on each record", async () => {
    const callbacks = renderMemo();
    const card = within(screen.getByRole("article"));
    expect(card.getByText(/周末整理资料/)).toHaveTextContent("保留正文换行");
    expect(screen.getByRole("article").querySelector("time")).toHaveAttribute("dateTime", memo.createdAt);
    expect(card.getByRole("link", { name: "example.com" })).toHaveAttribute("href", memo.sourceUrl);
    const tag = card.getByRole("button", { name: "筛选标签 阅读" });
    expect(tag).toHaveAttribute("aria-pressed", "true");
    await userEvent.setup().click(tag);
    expect(callbacks.onTag).toHaveBeenCalledWith("阅读");
  });

  it("keeps compact edit, save and delete actions labelled and keyboard accessible", async () => {
    const callbacks = renderMemo();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "标记已完成" }));
    expect(callbacks.onStatus).toHaveBeenCalledWith(memo.id, "done");
    await user.click(screen.getByRole("button", { name: "编辑" }));
    expect(callbacks.onEdit).toHaveBeenCalledWith(memo);
    const saveLink = screen.getByRole("link", { name: "转成网站收藏" });
    expect(saveLink).toHaveAttribute("title", "转成网站收藏");
    expect(saveLink).toHaveAttribute("href", `/save?url=${encodeURIComponent(memo.sourceUrl!)}&title=${encodeURIComponent(memo.body)}`);
    await user.tab();
    expect(saveLink).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "删除" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(callbacks.onDelete).toHaveBeenCalledWith(memo);
  });

  it("identifies completed records in mixed views and can move them back", async () => {
    const done = { ...memo, status: "done" as const, doneAt: memo.createdAt, sourceUrl: null, tags: [] };
    const callbacks = renderMemo(done);
    expect(screen.getByText("已完成", { exact: true })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "转成网站收藏" })).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "转回待处理" }));
    expect(callbacks.onStatus).toHaveBeenCalledWith(memo.id, "inbox");
  });

  it.each(["inbox", "done"] as const)("does not offer conversion to a note for %s records", (status) => {
    const callbacks = renderMemo({ ...memo, status });
    expect(screen.queryByRole("button", { name: "转为笔记" })).not.toBeInTheDocument();
    expect(callbacks.onStatus).not.toHaveBeenCalled();
  });

  it.each([
    ["note", null, "note", undefined, undefined],
    ["note", "2026-12-01T01:00:00Z", "note", "true", undefined],
    ["inbox", null, "todo", undefined, undefined],
    ["done", null, "todo", undefined, "true"],
  ] as const)("marks %s (pinned %s) as a %s sticky card for styling", (status, pinnedAt, kind, pinned, done) => {
    renderMemo({ ...memo, status, pinnedAt, doneAt: status === "done" ? memo.createdAt : null });
    const card = screen.getByRole("article");
    expect(card).toHaveAttribute("data-kind", kind);
    if (pinned) expect(card).toHaveAttribute("data-pinned", pinned); else expect(card).not.toHaveAttribute("data-pinned");
    if (done) expect(card).toHaveAttribute("data-done", done); else expect(card).not.toHaveAttribute("data-done");
    expect(card.querySelector(".memo-body-text")).toHaveTextContent("周末整理资料");
  });

  it.each([
    ["plain note", { status: "note" }],
    ["pinned note", { status: "note", pinnedAt: "2026-12-01T01:00:00Z" }],
  ] as [string, Partial<Memo>][])("clips a decorative paperclip onto a %s", (_label, patch) => {
    renderMemo({ ...memo, ...patch });
    const card = screen.getByRole("article");
    expect(card).toHaveAttribute("data-clip", "true");
    expect(card.querySelector(".memo-clip")).toHaveAttribute("aria-hidden", "true");
  });

  it.each([
    ["todo", { status: "inbox" }],
    ["done todo", { status: "done", doneAt: "2026-12-01T01:00:00Z" }],
  ] as [string, Partial<Memo>][])("keeps the %s without a paperclip", (_label, patch) => {
    renderMemo({ ...memo, ...patch });
    const card = screen.getByRole("article");
    expect(card).not.toHaveAttribute("data-clip");
    expect(card.querySelector(".memo-clip")).toBeNull();
  });

  it("disables completion during a pending change", async () => {
    const onStatus = vi.fn();
    render(<MemoItem memo={memo} onPin={vi.fn()} onStatus={onStatus} onEdit={vi.fn()} onDelete={vi.fn()} onTag={vi.fn()} statusPending />);
    const user = userEvent.setup();
    const complete = screen.getByRole("button", { name: "标记已完成" });
    expect(complete).toBeDisabled();
    await user.click(complete);
    expect(onStatus).not.toHaveBeenCalled();
  });
});
