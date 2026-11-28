import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import type { ComponentProps } from "react";
import type { Memo } from "@/server/db/memos";
import { createMemoAction, deleteMemoAction, getMemoSummaryAction, listMemoDaysAction, listMemosAction, setMemoStatusAction, updateMemoAction } from "../actions";
import { MemosView as ActualMemosView } from "./memos-view";

function MemosView(props: Omit<ComponentProps<typeof ActualMemosView>, "email" | "settings">) {
  return <ActualMemosView {...props} email="preview@example.com" settings={{
    displayName: "预览账号", avatarUrl: null, aiPrompt: null, aiActiveAccountId: null, aiAccounts: [],
  }} />;
}

vi.mock("@/features/collection/components/logout-button", () => ({ LogoutButton: () => null }));
vi.mock("@/features/settings/components/settings-dialog", () => ({ SettingsDialog: () => null }));

vi.mock("../actions", () => ({
  createMemoAction: vi.fn(),
  updateMemoAction: vi.fn(),
  setMemoStatusAction: vi.fn(),
  deleteMemoAction: vi.fn(),
  listMemosAction: vi.fn(),
  getMemoSummaryAction: vi.fn(),
  listMemoDaysAction: vi.fn(async () => ({ ok: true, days: [], firstCreatedAt: "2026-01-01T00:00:00.000Z" })),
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
    window.localStorage.clear();
    vi.mocked(getMemoSummaryAction).mockReturnValue(new Promise(() => {}));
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

    await user.click(screen.getByRole("button", { name: "+ 标签" }));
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
    expect(screen.getByRole("button", { name: "筛选标签 阅读" })).toBeInTheDocument();
  });

  it("shows known tags in the sidebar and toggles the selected tag", async () => {
    const user = userEvent.setup();
    render(
      <MemosView
        initialItems={[memo]}
        initialInboxTotal={1}
        initialDoneTotal={0}
        initialTags={[{ name: "待办", count: 2 }, { name: "阅读", count: 1 }]}
      />,
    );

    const filters = within(screen.getByRole("group", { name: "按标签筛选" }));
    const todoTag = filters.getByRole("button", { name: "筛选随记标签 待办" });
    await user.click(todoTag);
    expect(listMemosAction).toHaveBeenLastCalledWith({ status: "inbox", tag: "待办", offset: 0 });
    expect(todoTag).toHaveAttribute("aria-pressed", "true");

    await user.click(todoTag);
    expect(listMemosAction).toHaveBeenLastCalledWith({ status: "inbox", offset: 0 });
    expect(todoTag).toHaveAttribute("aria-pressed", "false");
  });

  it.each(["inbox", "done"] as const)("groups %s memos by local creation date and order", async (status) => {
    const older = { ...memo, id: "older", body: "前一天", status, createdAt: "2026-11-27T12:00:00" };
    const newerOnDay = { ...memo, id: "newer", body: "当天较新", status, createdAt: "2026-11-28T12:00:00" };
    const olderOnDay = { ...memo, id: "earlier", body: "当天较早", status, createdAt: "2026-11-28T10:00:00" };
    const items = [older, olderOnDay, newerOnDay];
    vi.mocked(listMemosAction).mockResolvedValue({ ok: true, items, total: items.length });

    const { container } = render(
      <MemosView
        initialItems={status === "inbox" ? items : []}
        initialInboxTotal={status === "inbox" ? items.length : 0}
        initialDoneTotal={status === "done" ? items.length : 0}
        initialTags={[]}
      />,
    );
    if (status === "done") {
      await userEvent.setup().click(screen.getByRole("button", { name: "已处理" }));
    }

    const groups = Array.from(container.querySelectorAll<HTMLElement>(".memo-day-group"));
    expect(groups.map((group) => group.dataset.date)).toEqual(["2026-11-28", "2026-11-27"]);
    const firstDayBodies = within(groups[0]).getAllByRole("article").map((item) => item.textContent ?? "");
    expect(firstDayBodies[0]).toContain("当天较新");
    expect(firstDayBodies[1]).toContain("当天较早");
    expect(within(groups[1]).getByText("前一天")).toBeInTheDocument();
  });

  it("groups UTC timestamps using the device time zone, including midnight boundaries", () => {
    const options = Intl.DateTimeFormat().resolvedOptions();
    const localZone = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
      .mockReturnValue({ ...options, timeZone: "America/Los_Angeles" });
    try {
      const { container } = render(
        <MemosView
          initialItems={[
            { ...memo, id: "today", createdAt: "2026-11-28T09:00:00.000Z" },
            { ...memo, id: "yesterday", createdAt: "2026-11-28T02:00:00.000Z" },
          ]}
          initialInboxTotal={2}
          initialDoneTotal={0}
          initialTags={[]}
        />,
      );

      expect(Array.from(container.querySelectorAll<HTMLElement>(".memo-day-group"))
        .map((group) => group.dataset.date)).toEqual(["2026-11-28", "2026-11-27"]);
    } finally {
      localZone.mockRestore();
    }
  });
});

describe("MemosView filters", () => {
  function renderView(items = [memo], inboxTotal = items.length) {
    return render(<MemosView initialItems={items} initialInboxTotal={inboxTotal} initialDoneTotal={2} initialTags={[]} />);
  }

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    vi.mocked(getMemoSummaryAction).mockReturnValue(new Promise(() => {}));
    vi.mocked(listMemosAction).mockResolvedValue({ ok: true, items: [memo], total: 1 });
    vi.mocked(setMemoStatusAction).mockResolvedValue({ ok: true });
  });
  afterEach(() => vi.useRealTimers());

  it("combines a chosen day with status, search and tag without replacing global counts, and clears the day", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 29, 12));
    vi.mocked(listMemoDaysAction).mockResolvedValue({ ok: true, days: [], firstCreatedAt: memo.createdAt });
    const user = userEvent.setup();
    renderView([memo], 12);
    await user.click(screen.getByRole("button", { name: "筛选标签 待办" }));
    await user.type(screen.getByRole("searchbox"), "水费");
    await waitFor(() => expect(listMemosAction).toHaveBeenLastCalledWith({ status: "inbox", q: "水费", tag: "待办", offset: 0 }));
    await user.click(screen.getByRole("button", { name: "选择日期" }));
    await user.click(await screen.findByRole("button", { name: "2026年11月28日，待处理 0 / 总数 0" }));
    const range = { createdFrom: new Date(2026, 10, 28).toISOString(), createdBefore: new Date(2026, 10, 29).toISOString() };
    expect(listMemosAction).toHaveBeenLastCalledWith({ ...range, status: "inbox", q: "水费", tag: "待办", offset: 0 });
    expect(screen.getByRole("button", { name: "待处理" })).toHaveTextContent("12");
    await user.click(screen.getByRole("button", { name: "已处理" }));
    expect(listMemosAction).toHaveBeenLastCalledWith({ ...range, status: "done", q: "水费", tag: "待办", offset: 0 });
    await user.click(screen.getByRole("button", { name: "清除日期筛选" }));
    expect(listMemosAction).toHaveBeenLastCalledWith({ status: "done", q: "水费", tag: "待办", offset: 0 });
  });

  it("switches today to all when choosing a date and clears an explicit date when returning to today", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 29, 12));
    const user = userEvent.setup();
    renderView();
    await user.click(screen.getByRole("button", { name: "今日记录" }));
    await user.click(screen.getByRole("button", { name: "选择日期" }));
    await user.click(await screen.findByRole("button", { name: "2026年11月28日，待处理 0 / 总数 0" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("全部随记");
    await user.click(screen.getByRole("button", { name: "今日记录" }));
    expect(screen.queryByRole("button", { name: "清除日期筛选" })).not.toBeInTheDocument();
    expect(listMemosAction).toHaveBeenLastCalledWith({ createdFrom: new Date(2026, 10, 29).toISOString(), createdBefore: new Date(2026, 10, 30).toISOString(), offset: 0 });
  });

  it("waits 300ms before searching and does not replace status totals with filtered totals", async () => {
    vi.useFakeTimers();
    renderView([memo], 5);
    const search = screen.getByRole("searchbox", { name: "搜索随记" });
    fireEvent.change(search, { target: { value: "  水费  " } });
    await act(async () => { await vi.advanceTimersByTimeAsync(299); });
    expect(listMemosAction).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(listMemosAction).toHaveBeenLastCalledWith({ status: "inbox", q: "水费", offset: 0 });
    expect(screen.getByRole("button", { name: "待处理" })).toHaveTextContent("5");

    fireEvent.change(search, { target: { value: " " } });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    expect(listMemosAction).toHaveBeenLastCalledWith({ status: "inbox", offset: 0 });
  });

  it("uses the shared collapsible sidebar and all four views with the active tag", async () => {
    const user = userEvent.setup();
    renderView();
    await user.click(screen.getByRole("button", { name: "筛选标签 待办" }));
    await user.click(screen.getByRole("button", { name: "全部随记" }));
    expect(listMemosAction).toHaveBeenLastCalledWith({ tag: "待办", offset: 0 });
    await user.click(screen.getByRole("button", { name: "今日记录" }));
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    expect(listMemosAction).toHaveBeenLastCalledWith({
      tag: "待办", offset: 0, createdFrom: start.toISOString(), createdBefore: end.toISOString(),
    });
    expect(screen.getByRole("heading", { level: 1, name: "今日记录" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "收起侧栏" }));
    expect(window.localStorage.getItem("pc.sidebar")).toBe("collapsed");
    expect(screen.queryByRole("navigation", { name: "随记视图" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "随记" })).toHaveAttribute("title", "随记");
    await user.click(screen.getByRole("button", { name: "展开侧栏" }));
    expect(screen.getByRole("button", { name: "今日记录" })).toHaveAttribute("aria-current", "page");
  });

  it("closes the mobile drawer after selecting a memo view and keeps a visible filter summary", async () => {
    const user = userEvent.setup();
    renderView();
    await user.click(screen.getByRole("button", { name: "打开菜单" }));
    const drawer = within(screen.getByRole("dialog", { name: "导航菜单" }));
    await user.click(drawer.getByRole("button", { name: "已处理" }));
    expect(screen.queryByRole("dialog", { name: "导航菜单" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "已处理", level: 1 })).toBeInTheDocument();
    expect(listMemosAction).toHaveBeenLastCalledWith({ status: "done", offset: 0 });
  });

  it("refreshes global counts and tags after saving without changing the selected view", async () => {
    const user = userEvent.setup();
    vi.mocked(getMemoSummaryAction).mockResolvedValue({
      ok: true, totals: { inbox: 40, done: 20, today: 35 }, tags: [{ name: "服务端标签", count: 30 }],
    });
    renderView();
    expect(await screen.findByRole("button", { name: "筛选随记标签 服务端标签" })).toHaveTextContent("30");
    expect(screen.getByRole("button", { name: "今日记录" })).toHaveTextContent("35");
    await user.click(screen.getByRole("button", { name: "全部随记" }));
    vi.mocked(createMemoAction).mockResolvedValueOnce({ ok: true, memo: { ...memo, id: "new" } });
    vi.mocked(getMemoSummaryAction).mockResolvedValue({
      ok: true, totals: { inbox: 41, done: 20, today: 36 }, tags: [{ name: "服务端标签", count: 31 }],
    });
    await user.type(screen.getByRole("textbox", { name: "快速记录随记" }), "新增{Enter}");
    await waitFor(() => expect(screen.getByRole("button", { name: "全部随记" })).toHaveTextContent("61"));
    expect(screen.getByRole("button", { name: "今日记录" })).toHaveTextContent("36");
    expect(screen.getByRole("button", { name: "全部随记" })).toHaveAttribute("aria-current", "page");
    expect(getMemoSummaryAction).toHaveBeenCalledTimes(2);
    expect(listMemosAction).toHaveBeenLastCalledWith({ offset: 0 });
  });

  it("refreshes the local-day range and current today list after midnight", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 29, 23, 59, 59, 900));
    renderView();
    fireEvent.click(screen.getByRole("button", { name: "今日记录" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    expect(getMemoSummaryAction).toHaveBeenCalledTimes(2);
    expect(listMemosAction).toHaveBeenLastCalledWith({
      createdFrom: new Date(2026, 10, 30).toISOString(),
      createdBefore: new Date(2026, 11, 1).toISOString(), offset: 0,
    });
  });

  it("keeps date and search conditions on today's later pages", async () => {
    vi.useFakeTimers();
    const firstPage = Array.from({ length: 20 }, (_, index) => ({ ...memo, id: `today-${index}` }));
    vi.mocked(listMemosAction).mockResolvedValue({ ok: true, items: firstPage, total: 21 });
    renderView();
    fireEvent.click(screen.getByRole("button", { name: "今日记录" }));
    fireEvent.change(screen.getByRole("searchbox", { name: "搜索随记" }), { target: { value: "水费" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    const firstQuery = vi.mocked(listMemosAction).mock.calls.at(-1)?.[0];
    vi.mocked(listMemosAction).mockResolvedValueOnce({ ok: true, items: [{ ...memo, id: "last" }], total: 21 });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "加载更多" })); });
    expect(listMemosAction).toHaveBeenLastCalledWith({ ...(firstQuery as object), offset: 20 });
    expect(firstQuery).toMatchObject({ q: "水费", createdFrom: expect.any(String), createdBefore: expect.any(String) });
    expect(screen.getAllByRole("article")).toHaveLength(21);
  });

  it("does not let a stale sidebar summary overwrite counts after a save", async () => {
    const user = userEvent.setup();
    let finishOld!: (value: Awaited<ReturnType<typeof getMemoSummaryAction>>) => void;
    vi.mocked(getMemoSummaryAction).mockReturnValueOnce(new Promise((resolve) => { finishOld = resolve; }));
    renderView();
    vi.mocked(createMemoAction).mockResolvedValueOnce({ ok: true, memo });
    vi.mocked(getMemoSummaryAction).mockResolvedValueOnce({ ok: true, totals: { inbox: 9, done: 2, today: 8 }, tags: [] });
    await user.type(screen.getByRole("textbox", { name: "快速记录随记" }), "新增{Enter}");
    await waitFor(() => expect(screen.getByRole("button", { name: "待处理" })).toHaveTextContent("9"));
    await act(async () => { finishOld({ ok: true, totals: { inbox: 1, done: 0, today: 1 }, tags: [] }); });
    expect(screen.getByRole("button", { name: "待处理" })).toHaveTextContent("9");
  });

  it.each(["全部随记", "今日记录"])("keeps a processed memo visible in %s", async (label) => {
    const user = userEvent.setup();
    renderView();
    await user.click(screen.getByRole("button", { name: label }));
    vi.mocked(listMemosAction).mockResolvedValueOnce({
      ok: true, items: [{ ...memo, status: "done" }], total: 1,
    });
    await user.click(screen.getByRole("button", { name: "标记已处理" }));
    expect(await screen.findByRole("button", { name: "移回待处理" })).toBeInTheDocument();
    expect(screen.getByText(memo.body)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: label })).toHaveAttribute("aria-current", "page");
    expect(getMemoSummaryAction).toHaveBeenCalledTimes(2);
  });

  it("refreshes sidebar counts and tags after a confirmed delete", async () => {
    const user = userEvent.setup();
    renderView();
    await user.click(screen.getByRole("button", { name: "删除" }));
    vi.mocked(deleteMemoAction).mockResolvedValueOnce({ ok: true });
    vi.mocked(listMemosAction).mockResolvedValueOnce({ ok: true, items: [], total: 0 });
    vi.mocked(getMemoSummaryAction).mockResolvedValueOnce({
      ok: true, totals: { inbox: 0, done: 2, today: 0 }, tags: [],
    });
    await user.click(within(screen.getByRole("dialog", { name: "删除这条随记？" })).getByRole("button", { name: "删除" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "待处理" })).toHaveTextContent("0"));
    expect(screen.getByRole("link", { name: "随记" })).toHaveTextContent(/^随记$/);
    expect(getMemoSummaryAction).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("restores a memo and status counts when processing is rejected", async () => {
    const user = userEvent.setup();
    renderView();
    vi.mocked(setMemoStatusAction).mockResolvedValueOnce({ ok: false, message: "保存失败，请重试" });
    await user.click(screen.getByRole("button", { name: "标记已处理" }));
    expect(await screen.findByText(memo.body)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "待处理" })).toHaveTextContent("1");
    expect(screen.getByRole("button", { name: "已处理" })).toHaveTextContent("2");
  });

  it("filters by an item tag, toggles it off, and clears via the visible filter summary", async () => {
    const user = userEvent.setup();
    renderView();
    await user.click(screen.getByRole("button", { name: "筛选标签 待办" }));
    expect(listMemosAction).toHaveBeenLastCalledWith({ status: "inbox", tag: "待办", offset: 0 });
    expect(screen.getByRole("button", { name: "筛选标签 待办" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "筛选标签 待办" }));
    expect(listMemosAction).toHaveBeenLastCalledWith({ status: "inbox", offset: 0 });
    await user.click(screen.getByRole("button", { name: "筛选标签 待办" }));
    await user.click(screen.getByRole("button", { name: "清除标签筛选" }));
    expect(listMemosAction).toHaveBeenLastCalledWith({ status: "inbox", offset: 0 });
    expect(window.location.search).toBe("");
  });

  it("keeps filters on load more and resets pagination when status changes", async () => {
    const user = userEvent.setup();
    const firstPage = Array.from({ length: 20 }, (_, i) => ({ ...memo, id: `memo-${i}` }));
    const { container } = renderView(firstPage, 21);
    vi.mocked(listMemosAction).mockResolvedValueOnce({ ok: true, items: firstPage, total: 21 });
    await user.click(screen.getAllByRole("button", { name: "筛选标签 待办" })[0]);
    vi.mocked(listMemosAction).mockResolvedValueOnce({ ok: true, items: [{ ...memo, id: "last" }], total: 21 });
    await user.click(screen.getByRole("button", { name: "加载更多" }));
    expect(listMemosAction).toHaveBeenLastCalledWith({ status: "inbox", tag: "待办", offset: 20 });
    expect(screen.getAllByRole("article")).toHaveLength(21);
    expect(container.querySelectorAll(".memo-day-group")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "加载更多" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "已处理" }));
    expect(listMemosAction).toHaveBeenLastCalledWith({ status: "done", tag: "待办", offset: 0 });
  });

  it("ignores a previous filter response that arrives after the current results", async () => {
    const user = userEvent.setup();
    let finishOld!: (result: Awaited<ReturnType<typeof listMemosAction>>) => void;
    vi.mocked(listMemosAction).mockReturnValueOnce(new Promise((resolve) => { finishOld = resolve; }));
    renderView();
    await user.click(screen.getByRole("button", { name: "筛选标签 待办" }));
    vi.mocked(listMemosAction).mockResolvedValueOnce({ ok: true, items: [{ ...memo, id: "new", body: "当前结果" }], total: 1 });
    await user.click(screen.getByRole("button", { name: "清除标签筛选" }));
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
    expect(screen.getByRole("button", { name: "待处理" })).toHaveTextContent("2");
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
    expect(screen.getByRole("button", { name: "待处理" })).toHaveTextContent("1");
  });

  it("reconciles status changes and undo with the active tag", async () => {
    const user = userEvent.setup();
    renderView();
    await user.click(screen.getByRole("button", { name: "筛选标签 待办" }));
    vi.mocked(listMemosAction).mockResolvedValueOnce({ ok: true, items: [], total: 0 });
    await user.click(screen.getByRole("button", { name: "标记已处理" }));
    expect(await screen.findByText("没有匹配的随记")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "待处理" })).toHaveTextContent("0");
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
