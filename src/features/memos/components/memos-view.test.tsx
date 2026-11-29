import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import type { ComponentProps } from "react";
import type { Memo } from "@/server/db/memos";
import { createMemoAction, deleteMemoAction, getMemoSummaryAction, listMemoDaysAction, listMemosAction, setMemoStatusAction, updateMemoAction } from "../actions";
import { MemosView as ActualMemosView } from "./memos-view";
import { clearMemoCache, getMemoCache, memoCacheKey, setMemoCache } from "./memo-cache";
import { parseMemoUrlState } from "../url-state";

function MemosView(props: Omit<ComponentProps<typeof ActualMemosView>, "email" | "settings" | "userId"> & { userId?: string }) {
  return <ActualMemosView userId="11111111-1111-4111-8111-111111111111" {...props} email="preview@example.com" settings={{
    displayName: "预览账号", avatarUrl: null, aiPrompt: null, aiActiveAccountId: null, aiAccounts: [],
  }} />;
}

vi.mock("@/features/collection/components/logout-button", () => ({ LogoutButton: () => null }));
vi.mock("@/features/settings/components/settings-dialog", () => ({ SettingsDialog: () => null }));
vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  for (const name of ["pushState", "replaceState"] as const) {
    const original = window.history[name].bind(window.history);
    window.history[name] = (...args: Parameters<History[typeof name]>) => {
      original(args[0], args[1], args[2]);
      window.dispatchEvent(new PopStateEvent("popstate"));
    };
  }
  return {
    usePathname: () => "/memos",
    useSearchParams: () => new URLSearchParams(useSyncExternalStore((listener) => {
      window.addEventListener("popstate", listener);
      return () => window.removeEventListener("popstate", listener);
    }, () => window.location.search, () => "")),
  };
});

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

beforeEach(() => {
  clearMemoCache();
  window.history.replaceState(null, "", "/memos");
});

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
    vi.mocked(listMemosAction).mockResolvedValue({ ok: true, items: [{ ...memo, tags: ["临时信息", "阅读"] }], total: 1 });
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

describe("MemosView recovery", () => {
  function renderView(items = [memo], total = items.length) {
    return render(<MemosView initialItems={items} initialInboxTotal={total} initialDoneTotal={0} initialTags={[]} />);
  }

  beforeEach(() => {
    vi.resetAllMocks();
    window.localStorage.clear();
    vi.mocked(getMemoSummaryAction).mockReturnValue(new Promise(() => {}));
    vi.mocked(listMemosAction).mockResolvedValue({ ok: true, items: [memo], total: 1 });
    vi.mocked(setMemoStatusAction).mockResolvedValue({ ok: true });
  });

  it("shows a failed filter in place without old records and retries the same view", async () => {
    const user = userEvent.setup();
    renderView();
    vi.mocked(listMemosAction).mockResolvedValueOnce({ ok: false, message: "列表暂时无法读取" });
    await user.click(screen.getByRole("button", { name: "已处理" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("列表暂时无法读取");
    expect(screen.queryByText(memo.body)).not.toBeInTheDocument();
    expect(screen.queryByText("还没有已处理的随记")).not.toBeInTheDocument();

    vi.mocked(listMemosAction).mockResolvedValueOnce({ ok: true, items: [{ ...memo, status: "done", body: "重试后的已处理记录" }], total: 1 });
    await user.click(screen.getByRole("button", { name: "重试" }));
    expect(await screen.findByText("重试后的已处理记录")).toBeInTheDocument();
    expect(listMemosAction).toHaveBeenLastCalledWith({ status: "done", offset: 0 });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("handles a rejected list request with a safe retryable error", async () => {
    const user = userEvent.setup();
    renderView();
    vi.mocked(listMemosAction).mockRejectedValueOnce(new Error("upstream implementation detail"));
    await user.click(screen.getByRole("button", { name: "已处理" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("请重试");
    expect(screen.queryByText("upstream implementation detail")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "重试" })).toBeInTheDocument();
  });

  it.each(["failure", "rejection"])("restores a status %s and all counts even if it cannot be reconciled", async (failure) => {
    const user = userEvent.setup();
    renderView();
    if (failure === "rejection") vi.mocked(setMemoStatusAction).mockRejectedValueOnce(new Error("network failure"));
    else vi.mocked(setMemoStatusAction).mockResolvedValueOnce({ ok: false, message: "处理保存失败" });
    vi.mocked(listMemosAction).mockResolvedValueOnce({ ok: false, message: "列表重读也失败" });
    await user.click(screen.getByRole("button", { name: "标记已处理" }));
    await waitFor(() => expect(listMemosAction).toHaveBeenCalled());
    expect(await screen.findByText(memo.body)).toBeInTheDocument();
    expect(screen.getByText("共 1 条随记")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "待处理" })).toHaveTextContent("1");
    expect(screen.getByRole("button", { name: "已处理" })).toHaveTextContent(/^已处理0$/);
  });

  it("does not restore an old-view record into a new filter after a status failure", async () => {
    const user = userEvent.setup();
    let failWrite!: (result: Awaited<ReturnType<typeof setMemoStatusAction>>) => void;
    vi.mocked(setMemoStatusAction).mockReturnValueOnce(new Promise((resolve) => { failWrite = resolve; }));
    renderView();
    await user.click(screen.getByRole("button", { name: "标记已处理" }));
    const done = { ...memo, id: "done", status: "done" as const, body: "另一个视图的记录" };
    vi.mocked(listMemosAction).mockResolvedValueOnce({ ok: true, items: [done], total: 1 });
    await user.click(screen.getByRole("button", { name: "已处理" }));
    expect(await screen.findByText(done.body)).toBeInTheDocument();
    vi.mocked(listMemosAction).mockResolvedValueOnce({ ok: false, message: "列表重读失败" });
    await act(async () => { failWrite({ ok: false, message: "处理保存失败" }); });
    expect(screen.getByText(done.body)).toBeInTheDocument();
    expect(screen.queryByText(memo.body)).not.toBeInTheDocument();
    expect(screen.getByText("共 1 条随记")).toBeInTheDocument();
  });

  it("keeps loaded records when loading more fails and retries that offset", async () => {
    const user = userEvent.setup();
    const first = Array.from({ length: 20 }, (_, index) => ({ ...memo, id: `memo-${index}` }));
    renderView(first, 21);
    vi.mocked(listMemosAction).mockResolvedValueOnce({ ok: false, message: "暂时无法加载更多" });
    await user.click(screen.getByRole("button", { name: "加载更多" }));
    expect(screen.getAllByRole("article")).toHaveLength(20);
    vi.mocked(listMemosAction).mockResolvedValueOnce({ ok: true, items: [{ ...memo, id: "last" }], total: 21 });
    await user.click(screen.getByRole("button", { name: "加载失败，点击重试" }));
    expect(screen.getAllByRole("article")).toHaveLength(21);
    expect(listMemosAction).toHaveBeenLastCalledWith({ status: "inbox", offset: 20 });
  });

  it("invalidates an older background read when an unfiltered edit succeeds", async () => {
    const user = userEvent.setup();
    let finishOld!: (result: Awaited<ReturnType<typeof listMemosAction>>) => void;
    renderView();
    const added = { ...memo, id: "new", body: "新增的虚构记录" };
    vi.mocked(createMemoAction).mockResolvedValueOnce({ ok: true, memo: added });
    vi.mocked(listMemosAction).mockReturnValueOnce(new Promise((resolve) => { finishOld = resolve; }));
    const capture = screen.getByRole("textbox", { name: "快速记录随记" });
    fireEvent.change(capture, { target: { value: added.body } });
    fireEvent.keyDown(capture, { key: "Enter" });
    await waitFor(() => expect(listMemosAction).toHaveBeenCalledTimes(1));

    await user.click(within(screen.getByText(memo.body).closest("article")!).getByRole("button", { name: "编辑" }));
    const dialog = within(screen.getByRole("dialog", { name: "编辑随记" }));
    const edited = { ...memo, body: "编辑已经保存的新正文", updatedAt: "2026-11-29T01:00:00.000Z" };
    vi.mocked(updateMemoAction).mockResolvedValueOnce({ ok: true, memo: edited });
    vi.mocked(listMemosAction).mockResolvedValue({ ok: true, items: [added, edited], total: 2 });
    fireEvent.change(dialog.getByRole("textbox", { name: "正文" }), { target: { value: edited.body } });
    await user.click(dialog.getByRole("button", { name: "保存" }));
    expect(await screen.findByText(edited.body)).toBeInTheDocument();
    await act(async () => { finishOld({ ok: true, items: [added, memo], total: 2 }); });
    expect(screen.getByText(edited.body)).toBeInTheDocument();
    expect(screen.queryByText(memo.body)).not.toBeInTheDocument();
    expect(getMemoCache(memoCacheKey(memo.userId, { status: "inbox" }))?.items.find((item) => item.id === memo.id)?.body).toBe(edited.body);
  });

  it("keeps every loaded page if one background page fails and blocks overlapping pagination", async () => {
    const user = userEvent.setup();
    const records = Array.from({ length: 45 }, (_, index) => ({ ...memo, id: `memo-${index}`, body: `虚构记录-${index}` }));
    renderView(records.slice(0, 20), records.length);
    vi.mocked(listMemosAction).mockResolvedValueOnce({ ok: true, items: records.slice(20, 40), total: records.length });
    await user.click(screen.getByRole("button", { name: "加载更多" }));
    expect(screen.getAllByRole("article")).toHaveLength(40);

    let failPage!: (result: Awaited<ReturnType<typeof listMemosAction>>) => void;
    vi.mocked(listMemosAction).mockResolvedValueOnce({ ok: true, items: records.slice(0, 20), total: records.length + 1 });
    vi.mocked(listMemosAction).mockReturnValueOnce(new Promise((resolve) => { failPage = resolve; }));
    vi.mocked(createMemoAction).mockResolvedValueOnce({ ok: true, memo: { ...memo, id: "new", body: "新建记录" } });
    await user.type(screen.getByRole("textbox", { name: "快速记录随记" }), "新建记录{Enter}");
    const more = screen.getByRole("button", { name: "加载更多" });
    expect(more).toBeDisabled();
    await user.click(more);
    expect(listMemosAction).toHaveBeenCalledTimes(3);
    expect(screen.getAllByRole("article")).toHaveLength(41);

    await act(async () => { failPage({ ok: false, message: "第二页暂时无法读取" }); });
    expect(screen.getAllByRole("article")).toHaveLength(41);
    expect(screen.getByText("虚构记录-39")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(more).toBeEnabled();
  });

  it.each(["create", "edit", "status", "undo", "delete"] as const)("preserves two loaded pages after %s", async (operation) => {
    const user = userEvent.setup();
    let records = Array.from({ length: 45 }, (_, index) => ({ ...memo, id: `memo-${index}`, body: `虚构记录-${String(index).padStart(2, "0")}` }));
    vi.mocked(listMemosAction).mockImplementation(async (input) => {
      const { offset } = input as { offset: number };
      return { ok: true, items: records.slice(offset, offset + 20), total: records.length };
    });
    renderView(records.slice(0, 20), records.length);
    await user.click(screen.getByRole("button", { name: "加载更多" }));
    expect(screen.getAllByRole("article")).toHaveLength(40);
    const target = records[39];
    setMemoCache("another-filter", { items: [memo], total: 1, pages: 1 });
    const card = () => within(screen.getByText(target.body).closest("article")!);

    if (operation === "create") {
      const added = { ...memo, id: "new", body: "新建记录" };
      vi.mocked(createMemoAction).mockImplementationOnce(async () => {
        records = [added, ...records];
        return { ok: true, memo: added };
      });
      await user.type(screen.getByRole("textbox", { name: "快速记录随记" }), "新建记录{Enter}");
    } else if (operation === "edit") {
      await user.click(card().getByRole("button", { name: "编辑" }));
      const dialog = within(screen.getByRole("dialog", { name: "编辑随记" }));
      vi.mocked(updateMemoAction).mockImplementationOnce(async () => {
        const edited = { ...target, body: "第二页修改后的正文" };
        records = records.map((item) => item.id === target.id ? edited : item);
        return { ok: true, memo: edited };
      });
      fireEvent.change(dialog.getByRole("textbox", { name: "正文" }), { target: { value: "第二页修改后的正文" } });
      await user.click(dialog.getByRole("button", { name: "保存" }));
    } else if (operation === "delete") {
      await user.click(card().getByRole("button", { name: "删除" }));
      vi.mocked(deleteMemoAction).mockImplementationOnce(async () => {
        records = records.filter((item) => item.id !== target.id);
        return { ok: true };
      });
      await user.click(within(screen.getByRole("dialog", { name: "删除这条随记？" })).getByRole("button", { name: "删除" }));
    } else {
      vi.mocked(setMemoStatusAction).mockImplementationOnce(async () => {
        records = records.filter((item) => item.id !== target.id);
        return { ok: true };
      });
      await user.click(card().getByRole("button", { name: "标记已处理" }));
      if (operation === "undo") {
        const action = vi.mocked(toast).mock.calls.at(-1)?.[1]?.action;
        if (!action || typeof action !== "object" || !("onClick" in action) || typeof action.onClick !== "function") {
          throw new Error("Expected an undo action");
        }
        vi.mocked(setMemoStatusAction).mockImplementationOnce(async () => {
          records = [...records, target];
          return { ok: true };
        });
        await act(async () => { action.onClick({} as never); });
      }
    }

    await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(40));
    expect(vi.mocked(listMemosAction).mock.calls.slice(-2).map(([input]) => input)).toEqual([
      { status: "inbox", offset: 0 }, { status: "inbox", offset: 20 },
    ]);
    expect(screen.getByText("虚构记录-38")).toBeInTheDocument();
    expect(getMemoCache("another-filter")).toBeUndefined();
  });
});

describe("MemosView cache", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getMemoSummaryAction).mockReturnValue(new Promise(() => {}));
  });

  it("restores cached pages after a view switch and preserves them on background failure", async () => {
    const user = userEvent.setup();
    const records = Array.from({ length: 45 }, (_, index) => ({ ...memo, id: `cached-${index}`, body: `缓存记录-${index}` }));
    render(<MemosView initialItems={records.slice(0, 20)} initialInboxTotal={45} initialDoneTotal={0} initialTags={[]} />);
    vi.mocked(listMemosAction).mockResolvedValueOnce({ ok: true, items: records.slice(20, 40), total: 45 });
    await user.click(screen.getByRole("button", { name: "加载更多" }));
    vi.mocked(listMemosAction).mockResolvedValueOnce({ ok: true, items: [], total: 0 });
    await user.click(screen.getByRole("button", { name: "已处理" }));
    let finish!: (value: Awaited<ReturnType<typeof listMemosAction>>) => void;
    const pending = new Promise<Awaited<ReturnType<typeof listMemosAction>>>((resolve) => { finish = resolve; });
    vi.mocked(listMemosAction).mockReturnValue(pending);
    await user.click(screen.getByRole("button", { name: "待处理" }));
    expect(screen.getAllByRole("article")).toHaveLength(40);
    expect(screen.queryByText("加载中…")).not.toBeInTheDocument();
    expect(vi.mocked(listMemosAction).mock.calls.slice(-2).map(([input]) => input)).toEqual([
      { status: "inbox", offset: 0 }, { status: "inbox", offset: 20 },
    ]);
    await act(async () => finish({ ok: false, message: "后台读取失败" }));
    expect(screen.getAllByRole("article")).toHaveLength(40);
  });

  it("restores a mounted user's cached pages without sharing them with another user", async () => {
    const key = memoCacheKey(memo.userId, { status: "inbox" });
    const cached = { ...memo, body: "仅属于用户 A 的缓存" };
    setMemoCache(key, { items: [cached], total: 22, pages: 2 });
    vi.mocked(listMemosAction).mockResolvedValue({ ok: false, message: "后台读取失败" });
    const first = render(<MemosView initialItems={[memo]} initialInboxTotal={1} initialDoneTotal={0} initialTags={[]} />);
    expect(screen.getByText(cached.body)).toBeInTheDocument();
    await waitFor(() => expect(listMemosAction).toHaveBeenCalledTimes(2));
    expect(screen.getByText(cached.body)).toBeInTheDocument();
    first.unmount();
    render(<MemosView userId="user-b" initialItems={[]} initialInboxTotal={0} initialDoneTotal={0} initialTags={[]} />);
    expect(screen.queryByText(cached.body)).not.toBeInTheDocument();
  });
});

describe("MemosView URL", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getMemoSummaryAction).mockReturnValue(new Promise(() => {}));
    vi.mocked(listMemosAction).mockResolvedValue({ ok: true, items: [memo], total: 1 });
  });

  it("uses push for views and tags, replace for search, and follows back and forward", async () => {
    const user = userEvent.setup();
    render(<MemosView initialItems={[memo]} initialInboxTotal={1} initialDoneTotal={0} initialTags={[{ name: "待办", count: 1 }]} />);
    const initialLength = window.history.length;
    await user.click(screen.getByRole("button", { name: "已处理" }));
    expect(window.location.search).toBe("?view=done");
    await user.click(screen.getByRole("button", { name: "筛选随记标签 待办" }));
    expect(new URLSearchParams(window.location.search).get("tag")).toBe("待办");
    expect(window.history.length).toBe(initialLength + 2);
    await user.type(screen.getByRole("searchbox", { name: "搜索随记" }), "水费");
    await waitFor(() => expect(new URLSearchParams(window.location.search).get("q")).toBe("水费"));
    expect(window.history.length).toBe(initialLength + 2);
    await act(async () => window.history.back());
    await waitFor(() => expect(window.location.search).toBe("?view=done"));
    expect(screen.getByRole("searchbox", { name: "搜索随记" })).toHaveValue("");
    expect(screen.queryByLabelText("清除标签筛选")).not.toBeInTheDocument();
    await act(async () => window.history.forward());
    await waitFor(() => expect(screen.getByRole("searchbox", { name: "搜索随记" })).toHaveValue("水费"));
    expect(screen.getByLabelText("清除标签筛选")).toBeInTheDocument();
  });

  it("keeps a matching nondefault server snapshot without an extra list request", () => {
    window.history.replaceState(null, "", "/memos?view=done&q=水费");
    const initialState = parseMemoUrlState(new URLSearchParams(window.location.search));
    render(<MemosView initialState={initialState} initialItems={[{ ...memo, status: "done" }]} initialTotal={1} initialInboxTotal={9} initialDoneTotal={3} initialTags={[]} />);
    expect(screen.getByRole("heading", { name: "已处理", level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "搜索随记" })).toHaveValue("水费");
    expect(screen.getByText("共 1 条随记")).toBeInTheDocument();
    expect(listMemosAction).not.toHaveBeenCalled();
  });

  it("loads a date deep link with device-local bounds instead of showing an unrelated server page", async () => {
    window.history.replaceState(null, "", "/memos?view=all&date=2026-11-28");
    const initialState = parseMemoUrlState(new URLSearchParams(window.location.search));
    render(<MemosView initialState={initialState} initialReady={false} initialItems={[]} initialTotal={0} initialInboxTotal={9} initialDoneTotal={3} initialTags={[]} />);
    expect(await screen.findByText(memo.body)).toBeInTheDocument();
    const input = vi.mocked(listMemosAction).mock.calls[0][0] as { createdFrom: string; createdBefore: string };
    expect(new Date(input.createdFrom).getDate()).toBe(28);
    expect(new Date(input.createdFrom).getHours()).toBe(0);
    expect(new Date(input.createdBefore).getDate()).toBe(29);
    expect(listMemosAction).toHaveBeenCalledTimes(1);
  });
});
