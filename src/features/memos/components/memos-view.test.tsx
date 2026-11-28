import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import type { Memo } from "@/server/db/memos";
import { createMemoAction, listMemosAction, setMemoStatusAction, updateMemoAction } from "../actions";
import { MemosView } from "./memos-view";

vi.mock("../actions", () => ({
  createMemoAction: vi.fn(),
  updateMemoAction: vi.fn(),
  setMemoStatusAction: vi.fn(),
  deleteMemoAction: vi.fn(),
  listMemosAction: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));

const memo: Memo = {
  id: "22222222-2222-4222-8222-222222222222",
  userId: "11111111-1111-4111-8111-111111111111",
  body: "周一交水费",
  sourceUrl: null,
  tags: ["待办", "临时信息"],
  status: "inbox",
  doneAt: null,
  createdAt: "2026-11-28T01:00:00.000Z",
  updatedAt: "2026-11-28T01:00:00.000Z",
};

describe("MemosView tags", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listMemosAction).mockResolvedValue({ ok: true, items: [memo], total: 1 });
  });

  it("keeps a newly created tag available as a suggestion after clearing the capture", async () => {
    const user = userEvent.setup();
    vi.mocked(createMemoAction).mockResolvedValue({
      ok: true,
      memo: { ...memo, tags: ["临时信息"] },
    });
    render(
      <MemosView initialItems={[]} initialInboxTotal={0} initialDoneTotal={0} initialTags={[]} />,
    );

    await user.click(screen.getByRole("button", { name: "+ 标签" }));
    await user.type(screen.getByRole("textbox", { name: "添加随记标签" }), "临时信息{Enter}");
    await user.type(screen.getByRole("textbox", { name: "快速记录随记" }), "周一交水费{Enter}");

    expect(await screen.findByRole("button", { name: "+ 临时信息" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "快速记录随记" })).toHaveValue("");
  });

  it("uses the shared picker to edit tags and sends the changed list to the action", async () => {
    const user = userEvent.setup();
    vi.mocked(updateMemoAction).mockResolvedValue({
      ok: true,
      memo: { ...memo, tags: ["临时信息", "阅读"] },
    });
    render(
      <MemosView
        initialItems={[memo]}
        initialInboxTotal={1}
        initialDoneTotal={0}
        initialTags={[{ name: "待办", count: 1 }, { name: "阅读", count: 1 }]}
      />,
    );

    await user.click(screen.getByRole("button", { name: "编辑" }));
    const dialog = within(await screen.findByRole("dialog", { name: "编辑随记" }));
    await user.click(dialog.getByRole("button", { name: "移除标签 待办" }));
    await user.click(dialog.getByRole("button", { name: "+ 标签" }));
    await user.click(dialog.getByRole("button", { name: "+ 阅读" }));
    await user.click(dialog.getByRole("button", { name: "保存" }));

    expect(updateMemoAction).toHaveBeenCalledWith(memo.id, {
      body: memo.body,
      sourceUrl: null,
      tags: ["临时信息", "阅读"],
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByText("阅读", { exact: true })).toBeInTheDocument();
  });
});

describe("MemosView filters", () => {
  function renderView(items = [memo], inboxTotal = items.length) {
    return render(<MemosView initialItems={items} initialInboxTotal={inboxTotal} initialDoneTotal={2} initialTags={[]} />);
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listMemosAction).mockResolvedValue({ ok: true, items: [memo], total: 1 });
    vi.mocked(setMemoStatusAction).mockResolvedValue({ ok: true });
  });
  afterEach(() => vi.useRealTimers());

  it("waits 300ms before searching and does not replace status totals with filtered totals", async () => {
    vi.useFakeTimers();
    renderView([memo], 5);
    const search = screen.getByRole("searchbox", { name: "搜索随记" });
    fireEvent.change(search, { target: { value: "  水费  " } });
    await act(async () => { await vi.advanceTimersByTimeAsync(299); });
    expect(listMemosAction).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(listMemosAction).toHaveBeenLastCalledWith({ status: "inbox", q: "水费", offset: 0 });
    expect(screen.getByRole("tab", { name: "待处理 5" })).toBeInTheDocument();

    fireEvent.change(search, { target: { value: " " } });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    expect(listMemosAction).toHaveBeenLastCalledWith({ status: "inbox", offset: 0 });
  });

  it("filters by a tag, toggles it off, and supports the clear chip", async () => {
    const user = userEvent.setup();
    renderView();
    await user.click(screen.getByRole("button", { name: "筛选标签 待办" }));
    expect(listMemosAction).toHaveBeenLastCalledWith({ status: "inbox", tag: "待办", offset: 0 });
    expect(screen.getByRole("button", { name: "筛选标签 待办" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "筛选标签 待办" }));
    expect(listMemosAction).toHaveBeenLastCalledWith({ status: "inbox", offset: 0 });
    await user.click(screen.getByRole("button", { name: "筛选标签 待办" }));
    await user.click(screen.getByRole("button", { name: "清除标签筛选 待办" }));
    expect(listMemosAction).toHaveBeenLastCalledWith({ status: "inbox", offset: 0 });
    expect(window.location.search).toBe("");
  });

  it("keeps filters on load more and resets pagination when status changes", async () => {
    const user = userEvent.setup();
    const firstPage = Array.from({ length: 20 }, (_, i) => ({ ...memo, id: `memo-${i}` }));
    renderView(firstPage, 21);
    vi.mocked(listMemosAction).mockResolvedValueOnce({ ok: true, items: firstPage, total: 21 });
    await user.click(screen.getAllByRole("button", { name: "筛选标签 待办" })[0]);
    vi.mocked(listMemosAction).mockResolvedValueOnce({ ok: true, items: [{ ...memo, id: "last" }], total: 21 });
    await user.click(screen.getByRole("button", { name: "加载更多" }));
    expect(listMemosAction).toHaveBeenLastCalledWith({ status: "inbox", tag: "待办", offset: 20 });
    expect(screen.getAllByRole("article")).toHaveLength(21);
    expect(screen.queryByRole("button", { name: "加载更多" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "已处理 2" }));
    expect(listMemosAction).toHaveBeenLastCalledWith({ status: "done", tag: "待办", offset: 0 });
  });

  it("ignores a previous filter response that arrives after the current results", async () => {
    const user = userEvent.setup();
    let finishOld!: (result: Awaited<ReturnType<typeof listMemosAction>>) => void;
    vi.mocked(listMemosAction).mockReturnValueOnce(new Promise((resolve) => { finishOld = resolve; }));
    renderView();
    await user.click(screen.getByRole("button", { name: "筛选标签 待办" }));
    vi.mocked(listMemosAction).mockResolvedValueOnce({ ok: true, items: [{ ...memo, id: "new", body: "当前结果" }], total: 1 });
    await user.click(screen.getByRole("button", { name: "清除标签筛选 待办" }));
    expect(await screen.findByText("当前结果")).toBeInTheDocument();
    await act(async () => { finishOld({ ok: true, items: [memo], total: 1 }); });
    expect(screen.queryByText(memo.body)).not.toBeInTheDocument();
    expect(screen.getByText("当前结果")).toBeInTheDocument();
  });

  it("does not optimistically insert an unrelated capture into an active filter", async () => {
    const user = userEvent.setup();
    renderView();
    await user.click(screen.getByRole("button", { name: "筛选标签 待办" }));
    vi.mocked(createMemoAction).mockResolvedValueOnce({ ok: true, memo: { ...memo, id: "unrelated", body: "买菜", tags: [] } });
    await user.type(screen.getByRole("textbox", { name: "快速记录随记" }), "买菜{Enter}");
    await waitFor(() => expect(screen.getByRole("textbox", { name: "快速记录随记" })).toHaveValue(""));
    expect(screen.queryByText("买菜")).not.toBeInTheDocument();
    expect(listMemosAction).toHaveBeenLastCalledWith({ status: "inbox", tag: "待办", offset: 0 });
    expect(screen.getByRole("tab", { name: "待处理 2" })).toBeInTheDocument();
  });

  it("removes a memo that no longer matches after editing", async () => {
    const user = userEvent.setup();
    renderView();
    await user.click(screen.getByRole("button", { name: "筛选标签 待办" }));
    await user.click(screen.getByRole("button", { name: "编辑" }));
    const dialog = within(screen.getByRole("dialog", { name: "编辑随记" }));
    await user.click(dialog.getByRole("button", { name: "移除标签 待办" }));
    vi.mocked(updateMemoAction).mockResolvedValueOnce({ ok: true, memo: { ...memo, tags: ["临时信息"] } });
    vi.mocked(listMemosAction).mockResolvedValueOnce({ ok: true, items: [], total: 0 });
    await user.click(dialog.getByRole("button", { name: "保存" }));
    expect(await screen.findByText("没有匹配的随记")).toBeInTheDocument();
    expect(screen.queryByText(memo.body)).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "待处理 1" })).toBeInTheDocument();
  });

  it("reconciles status changes and undo with the active tag", async () => {
    const user = userEvent.setup();
    renderView();
    await user.click(screen.getByRole("button", { name: "筛选标签 待办" }));
    vi.mocked(listMemosAction).mockResolvedValueOnce({ ok: true, items: [], total: 0 });
    await user.click(screen.getByRole("button", { name: "标记已处理" }));
    expect(await screen.findByText("没有匹配的随记")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "待处理 0" })).toBeInTheDocument();
    const action = vi.mocked(toast).mock.calls[0][1]?.action;
    if (!action || typeof action !== "object" || !("onClick" in action) || typeof action.onClick !== "function") {
      throw new Error("Expected an undo action");
    }
    await act(async () => { action.onClick({} as never); });
    expect(await screen.findByText(memo.body)).toBeInTheDocument();
    expect(setMemoStatusAction).toHaveBeenLastCalledWith(memo.id, "inbox");
    expect(listMemosAction).toHaveBeenLastCalledWith({ status: "inbox", tag: "待办", offset: 0 });
  });
});
