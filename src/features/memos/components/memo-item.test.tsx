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
  createdAt: "2026-11-29T01:00:00.000Z",
  updatedAt: "2026-11-29T01:00:00.000Z",
};

function renderMemo(value: Memo = memo) {
  const callbacks = { onStatus: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn(), onTag: vi.fn() };
  render(<MemoItem memo={value} activeTag="阅读" {...callbacks} />);
  return callbacks;
}

describe("MemoItem card", () => {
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
    await user.click(screen.getByRole("button", { name: "标记已处理" }));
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
    expect(screen.getByText("已处理", { exact: true })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "转成网站收藏" })).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "移回待处理" }));
    expect(callbacks.onStatus).toHaveBeenCalledWith(memo.id, "inbox");
  });
});
