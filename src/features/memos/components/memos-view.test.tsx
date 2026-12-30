import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import type { ComponentProps } from "react";
import type { Memo } from "@/server/db/memos";
import { SESSION_EXPIRED_EVENT } from "@/lib/read-api";
import { generateTitleAction } from "@/features/settings/actions";
import { syncMemoAction, deleteMemoAction, renameMemoTagAction, setMemoPinnedAction, setMemoStatusAction, updateMemoAction } from "../actions";
import { readMemoDataset, readMemos, readMemoSummary, readMemoDays } from "../reads";
import { addLocalMemo } from "../local-outbox";
import { MEMO_SAVE_TIMEOUT_MS, MemosView as ActualMemosView } from "./memos-view";
import { clearMemoCache, getMemoCache, memoCacheKey, setMemoCache } from "./memo-cache";
import { parseMemoUrlState } from "../url-state";
import { memoDayRange } from "../dates";

function MemosView(props: Omit<ComponentProps<typeof ActualMemosView>, "email" | "settings" | "userId"> & { userId?: string }) {
  return <ActualMemosView userId="11111111-1111-4111-8111-111111111111" initialState={parseMemoUrlState(new URLSearchParams(window.location.search))} {...props} email="preview@example.com" settings={{
    displayName: "预览账号", avatarUrl: null,
  }} />;
}

/** 写入一条 31 秒前的缓存，模拟已过新鲜期、挂载时仍需后台复查的情况。 */
function setStaleMemoCache(key: string, entry: Parameters<typeof setMemoCache>[1]) {
  const now = Date.now();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now - 31_000);
  setMemoCache(key, entry);
  vi.useRealTimers();
}

vi.mock("@/features/collection/components/logout-button", () => ({ LogoutButton: () => null }));
vi.mock("@/features/settings/components/settings-dialog", () => ({ SettingsDialog: () => null }));
vi.mock("@/features/settings/actions", () => ({ generateTitleAction: vi.fn() }));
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
  syncMemoAction: vi.fn(),
  updateMemoAction: vi.fn(),
  setMemoStatusAction: vi.fn(),
  setMemoPinnedAction: vi.fn(),
  deleteMemoAction: vi.fn(),
  renameMemoTagAction: vi.fn(),
}));

vi.mock("../reads", () => ({
  readMemoDataset: vi.fn(),
  readMemos: vi.fn(),
  readMemoSummary: vi.fn(),
  readMemoDays: vi.fn(async () => ({ ok: true, days: [], firstCreatedAt: "2026-01-01T00:00:00.000Z" })),
}));

vi.mock("motion/react-m", async importOriginal => {
  const motion = await importOriginal<typeof import("motion/react-m")>();
  return {
    ...motion,
    article: (props: ComponentProps<typeof motion.article>) =>
      <motion.article {...props} data-layout-id={props.layoutId} data-layout={props.layout} />,
  };
});

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }));

beforeEach(() => {
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.stubGlobal("IDBKeyRange", IDBKeyRange);
  localStorage.clear();
  clearMemoCache();
  window.history.replaceState(null, "", "/memos?view=inbox");
});
afterEach(() => vi.restoreAllMocks());

async function setKeyword(q: string) {
  const params = new URLSearchParams(window.location.search);
  params.set("q", q);
  await act(async () => window.history.replaceState(null, "", "/memos?" + params));
}

const memo: Memo = {
  id: "22222222-2222-4222-8222-222222222222",
  userId: "11111111-1111-4111-8111-111111111111",
  title: null,
  body: "周一交水费",
  sourceUrl: null,
  tags: ["待办", "临时信息"],
  status: "inbox",
  doneAt: null,
  pinnedAt: null,
  createdAt: "2026-11-28T01:00:00.000Z",
  updatedAt: "2026-11-28T01:00:00.000Z",
};

function content({ title, body, sourceUrl, tags }: Memo) {
  return { title, body, sourceUrl, tags };
}

/** 返回已打开的顶部「标签」浮层；未打开时点击打开（布局重构步骤 6）。 */
async function directory(user: ReturnType<typeof userEvent.setup>) {
  const panel = () => document.querySelector<HTMLElement>(".hover-menu-panel");
  if (panel()) return within(panel()!);
  await user.click(screen.getByRole("button", { name: "标签" }));
  return within(panel()!);
}

/** 从 Dock「写随记」打开便签编辑器（随记步骤 2），返回弹窗范围。 */
async function compose(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "写随记" }));
  return within(await screen.findByRole("dialog", { name: "写随记" }));
}

/** 未保存时用 Esc 收起便签编辑器。 */
async function closeCompose(user: ReturnType<typeof userEvent.setup>) {
  const sheet = within(screen.getByRole("dialog", { name: "写随记" }));
  await waitFor(() => expect(sheet.getByRole("button", { name: "关闭" })).toBeEnabled());
  await user.keyboard("{Escape}");
  await expectComposeClosed();
}

async function expectComposeClosed() {
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "写随记" })).not.toBeInTheDocument());
}

/** 打开「写随记」，切到待办写一条并保存，保存完成后收起。 */
async function captureTodo(user: ReturnType<typeof userEvent.setup>, body: string) {
  const sheet = await compose(user);
  const entries = sheet.queryByRole("group", { name: "记录入口" });
  if (entries) await user.click(within(entries).getByRole("button", { name: "添加待办" }));
  const field = sheet.getByRole("textbox", { name: "待办事项" });
  await user.type(field, body);
  await user.click(within(field.closest("section")!).getByRole("button", { name: "添加待办" }));
  await expectComposeClosed();
}

/** 顶部路径栏的条数（“共 N 条随记”工具条已移除）。 */
const topbarCount = () => document.querySelector(".topbar-count");

describe("MemosView tags", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    vi.mocked(readMemoSummary).mockReturnValue(new Promise(() => {}));
    vi.mocked(readMemos).mockResolvedValue({ ok: true, items: [memo], total: 1 });
  });

  it("keeps note and todo suggestions separate in capture and edit", async () => {
    window.history.replaceState(null, "", "/memos");
    const user = userEvent.setup();
    render(<MemosView initialItems={[memo]} initialInboxTotal={1} initialDoneTotal={0}
      initialTags={[{ type: "note", name: "灵感", count: 2 }, { type: "todo", name: "任务", count: 3 }]} />);
    const sheet = await compose(user);
    expect(sheet.getByRole("button", { name: "灵感" })).toBeInTheDocument();
    expect(sheet.queryByRole("button", { name: "任务" })).not.toBeInTheDocument();
    await user.click(within(sheet.getByRole("group", { name: "记录入口" })).getByRole("button", { name: "添加待办" }));
    expect(sheet.getByRole("button", { name: "任务" })).toBeInTheDocument();
    expect(sheet.queryByRole("button", { name: "灵感" })).not.toBeInTheDocument();
    await closeCompose(user);
    await user.click(screen.getByRole("button", { name: "编辑" }));
    const dialog = within(screen.getByRole("dialog", { name: "编辑随记" }));
    expect(dialog.getByRole("button", { name: "任务" })).toBeInTheDocument();
    expect(dialog.queryByRole("button", { name: "灵感" })).not.toBeInTheDocument();
  });

  it("renames only the selected tag category and moves the active filter to its new name", async () => {
    window.history.replaceState(null, "", "/memos?tag=工作&tagType=note");
    const user = userEvent.setup();
    vi.mocked(renameMemoTagAction).mockResolvedValue({ ok: true, updated: 1 });
    render(<MemosView initialItems={[]} initialInboxTotal={1} initialNoteTotal={1} initialDoneTotal={0}
      initialTags={[{ type: "note", name: "工作", count: 1 }, { type: "todo", name: "工作", count: 1 }]} />);
    await user.click((await directory(user)).getByRole("button", { name: "管理笔记标签" }));
    await user.click(screen.getByRole("button", { name: "重命名标签 工作" }));
    const field = screen.getByLabelText("把标签 工作 重命名为");
    await user.clear(field);
    await user.type(field, "项目{Enter}");
    await waitFor(() => expect(renameMemoTagAction).toHaveBeenCalledWith(memo.userId, { type: "note", from: "工作", to: "项目" }));
    await waitFor(() => expect(vi.mocked(readMemos).mock.calls.at(-1)?.[0]).toEqual({ tag: "项目", tagType: "note", offset: 0 }));
    expect(new URLSearchParams(window.location.search).get("tag")).toBe("项目");
    await user.keyboard("{Escape}");
    const tagPanel = await directory(user);
    await user.click(tagPanel.getByRole("button", { name: "待办标签" }));
    expect(within(tagPanel.getByRole("group", { name: "待办标签筛选" })).getByRole("button", { name: "筛选随记标签 工作" })).toBeInTheDocument();
  });

  it("keeps immutable unsynced uploads intact and asks to sync before renaming their category", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await addLocalMemo(memo.userId, { body: "未同步待办", tags: ["工作"], status: "inbox" });
    const user = userEvent.setup();
    render(<MemosView initialItems={[]} initialInboxTotal={1} initialDoneTotal={0} initialTags={[{ type: "todo", name: "工作", count: 1 }]} />);
    await user.click((await directory(user)).getByRole("button", { name: "管理待办标签" }));
    await user.click(screen.getByRole("button", { name: "重命名标签 工作" }));
    const field = screen.getByLabelText("把标签 工作 重命名为");
    await user.clear(field);
    await user.type(field, "项目{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("还有待同步待办");
    expect(field).toHaveValue("项目");
    expect(renameMemoTagAction).not.toHaveBeenCalled();
  });

  it("keeps a newly created tag available as a suggestion after clearing the capture", async () => {
    const user = userEvent.setup();
    vi.mocked(syncMemoAction).mockResolvedValue({
      ok: true,
      memo: { ...memo, tags: ["临时信息"] },
    });
    render(
      <MemosView initialItems={[]} initialInboxTotal={0} initialDoneTotal={0} initialTags={[]} />,
    );

    const sheet = await compose(user);
    await user.type(sheet.getByRole("textbox", { name: "添加随记标签" }), "临时信息{Enter}");
    await user.type(sheet.getByRole("textbox", { name: "待办事项" }), "周一交水费");
    await user.click(screen.getByRole("button", { name: "添加待办" }));

    await expectComposeClosed();
    await compose(user);
    expect(await screen.findByRole("button", { name: "临时信息" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "待办事项" })).toHaveValue("");
  });

  it("keeps paginated edits open through failure until the server confirms a retry", async () => {
    const user = userEvent.setup();
    render(<MemosView initialItems={[memo]} initialInboxTotal={1} initialDoneTotal={0} initialTags={[]} />);
    let finish!: (result: Awaited<ReturnType<typeof updateMemoAction>>) => void;
    vi.mocked(updateMemoAction).mockRejectedValueOnce(new Error("offline"))
      .mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    await user.click(screen.getByRole("button", { name: "编辑" }));
    const dialog = within(screen.getByRole("dialog", { name: "编辑随记" }));
    const body = dialog.getByRole("textbox", { name: "正文" });
    fireEvent.change(body, { target: { value: "等待确认" } });
    await user.click(dialog.getByRole("button", { name: "保存" }));
    expect(body).toHaveValue("等待确认");
    expect(body).toBeEnabled();
    await user.click(dialog.getByRole("button", { name: "保存" }));
    expect(body).toBeVisible();
    expect(body).toBeDisabled();
    await act(async () => finish({ ok: true, memo: { ...memo, body: "等待确认" } }));
    expect(screen.queryByRole("dialog", { name: "编辑随记" })).toBeNull();
  });

  it("uses the shared picker to edit tags and sends the changed list to the action", async () => {
    const user = userEvent.setup();
    vi.mocked(updateMemoAction).mockResolvedValue({
      ok: true,
      memo: { ...memo, tags: ["临时信息", "阅读"] },
    });
    vi.mocked(readMemos).mockResolvedValue({ ok: true, items: [{ ...memo, tags: ["临时信息", "阅读"] }], total: 1 });
    render(
      <MemosView
        initialItems={[memo]}
        initialInboxTotal={1}
        initialDoneTotal={0}
        initialTags={[{ type: "todo", name: "待办", count: 1 }, { type: "todo", name: "阅读", count: 1 }]}
      />,
    );

    await user.click(screen.getByRole("button", { name: "编辑" }));
    const dialog = within(await screen.findByRole("dialog", { name: "编辑随记" }));
    await user.click(dialog.getByRole("button", { name: "移除标签 待办" }));
    await user.click(dialog.getByRole("button", { name: "阅读" }));
    await user.click(dialog.getByRole("button", { name: "保存" }));

    expect(updateMemoAction).toHaveBeenCalledWith(memo.userId, memo.id, {
      title: null,
      body: memo.body,
      sourceUrl: null,
      tags: ["临时信息", "阅读"],
      original: content(memo),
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
        initialTags={[{ type: "todo", name: "待办", count: 2 }, { type: "todo", name: "阅读", count: 1 }]}
      />,
    );

    // 选中标签后目录面板关闭，每次重新打开取最新按钮。
    const todoTag = async () =>
      within((await directory(user)).getByRole("group", { name: "待办标签筛选" })).getByRole("button", { name: "筛选随记标签 待办" });
    await user.click(await todoTag());
    expect(vi.mocked(readMemos).mock.calls.at(-1)?.[0]).toEqual({ status: "inbox", tag: "待办", offset: 0 });
    expect(await todoTag()).toHaveAttribute("aria-pressed", "true");

    await user.click(await todoTag());
    expect(vi.mocked(readMemos).mock.calls.at(-1)?.[0]).toEqual({ status: "inbox", offset: 0 });
    expect(await todoTag()).toHaveAttribute("aria-pressed", "false");
  });

  it.each(["inbox", "done"] as const)("groups %s memos by local creation date and order", async (status) => {
    const older = { ...memo, id: "older", body: "前一天", status, createdAt: "2026-11-27T12:00:00" };
    const newerOnDay = { ...memo, id: "newer", body: "当天较新", status, createdAt: "2026-11-28T12:00:00" };
    const olderOnDay = { ...memo, id: "earlier", body: "当天较早", status, createdAt: "2026-11-28T10:00:00" };
    const items = [older, olderOnDay, newerOnDay];
    vi.mocked(readMemos).mockResolvedValue({ ok: true, items, total: items.length });

    const { container } = render(
      <MemosView
        initialItems={status === "inbox" ? items : []}
        initialInboxTotal={status === "inbox" ? items.length : 0}
        initialDoneTotal={status === "done" ? items.length : 0}
        initialTags={[]}
      />,
    );
    if (status === "done") {
      await userEvent.setup().click(screen.getByRole("button", { name: "已完成" }));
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
    vi.mocked(readMemoSummary).mockReturnValue(new Promise(() => {}));
    vi.mocked(readMemos).mockResolvedValue({ ok: true, items: [memo], total: 1 });
    vi.mocked(setMemoStatusAction).mockResolvedValue({ ok: true, memo: { ...memo, status: "done" } });
  });
  afterEach(() => vi.useRealTimers());

  it("combines a chosen day with status, search and tag without replacing global counts, and clears the day", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 29, 12));
    vi.mocked(readMemoDays).mockResolvedValue({ ok: true, days: [], firstCreatedAt: memo.createdAt });
    const user = userEvent.setup();
    renderView([memo], 12);
    await user.click(screen.getByRole("button", { name: "筛选标签 待办" }));
    await setKeyword("水费");
    await waitFor(() => expect(vi.mocked(readMemos).mock.calls.at(-1)?.[0]).toEqual({ status: "inbox", q: "水费", tag: "待办", offset: 0 }));
    await user.click(screen.getByRole("button", { name: "选择日期" }));
    await user.click(await screen.findByRole("button", { name: "2026年11月28日，待办 0 / 总数 0" }));
    const trigger = screen.getByRole("button", { name: "2026-11-28" });
    expect(within(trigger).getByText("11-28")).toBeInTheDocument();
    expect(within(trigger).getByText("2026-11-28")).toBeInTheDocument();
    const range = { createdFrom: new Date(2026, 10, 28).toISOString(), createdBefore: new Date(2026, 10, 29).toISOString() };
    expect(vi.mocked(readMemos).mock.calls.at(-1)?.[0]).toEqual({ ...range, status: "inbox", q: "水费", tag: "待办", offset: 0 });
    expect(screen.getByRole("button", { name: "待处理" })).toHaveTextContent("12");
    await user.click(screen.getByRole("button", { name: "已完成" }));
    expect(vi.mocked(readMemos).mock.calls.at(-1)?.[0]).toEqual({ ...range, status: "done", q: "水费", tag: "待办", offset: 0 });
    await user.click(screen.getByRole("button", { name: "清除日期筛选" }));
    expect(vi.mocked(readMemos).mock.calls.at(-1)?.[0]).toEqual({ status: "done", q: "水费", tag: "待办", offset: 0 });
  });

  it("switches today to all when choosing a date and selects today from the calendar", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 29, 12));
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/memos?view=today");
    renderView();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("今日记录");
    await user.click(screen.getByRole("button", { name: "选择日期" }));
    await user.click(await screen.findByRole("button", { name: "2026年11月28日，待办 0 / 总数 0" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("全部随记");
    await user.click(screen.getByRole("button", { name: "2026-11-28" }));
    await user.click(screen.getByRole("button", { name: "今天" }));
    expect(screen.getByRole("button", { name: "2026-11-29" })).toBeInTheDocument();
    expect(vi.mocked(readMemos).mock.calls.at(-1)?.[0]).toEqual({ createdFrom: new Date(2026, 10, 29).toISOString(), createdBefore: new Date(2026, 10, 30).toISOString(), offset: 0 });
  });

  it("clears a keyword without replacing status totals with filtered totals", async () => {
    renderView([memo], 5);
    await setKeyword("水费");
    expect(vi.mocked(readMemos).mock.calls.at(-1)?.[0]).toEqual({ status: "inbox", q: "水费", offset: 0 });
    expect(screen.getByRole("button", { name: "待处理" })).toHaveTextContent("5");
    await userEvent.setup().click(screen.getByLabelText("清除搜索筛选"));
    expect(vi.mocked(readMemos).mock.calls.at(-1)?.[0]).toEqual({ status: "inbox", offset: 0 });
  });

  it("combines the today shortcut with the active tag", async () => {
    const user = userEvent.setup();
    renderView();
    await user.click(screen.getByRole("button", { name: "筛选标签 待办" }));
    await user.click(screen.getByRole("button", { name: "全部" }));
    expect(vi.mocked(readMemos).mock.calls.at(-1)?.[0]).toEqual({ tag: "待办", tagType: "todo", offset: 0 });
    await user.click(screen.getByRole("button", { name: "选择日期" }));
    await user.click(screen.getByRole("button", { name: "今天" }));
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    expect(vi.mocked(readMemos).mock.calls.at(-1)?.[0]).toEqual({
      tag: "待办", tagType: "todo", offset: 0, createdFrom: start.toISOString(), createdBefore: end.toISOString(),
    });
    expect(screen.getByRole("button", { name: "全部" })).toHaveAttribute("aria-current", "page");
  });

  it("selects a memo view from the topbar and keeps the page heading in sync", async () => {
    const user = userEvent.setup();
    renderView();
    expect(screen.queryByRole("button", { name: "打开目录" })).toBeNull();
    expect(screen.getByRole("group", { name: "待办状态" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "已完成" }));
    expect(screen.getByRole("button", { name: "已完成" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { name: "已完成", level: 1 })).toBeInTheDocument();
    expect(vi.mocked(readMemos).mock.calls.at(-1)?.[0]).toEqual({ status: "done", offset: 0 });
  });

  it("uses the server's today count on mount when the device day matches", async () => {
    render(<MemosView initialItems={[memo]} initialInboxTotal={1} initialDoneTotal={2} initialTags={[]}
      initialToday={{ range: memoDayRange(), total: 7 }} />);
    expect(screen.queryByRole("button", { name: "今日记录" })).toBeNull();
    expect(readMemoSummary).not.toHaveBeenCalled();
  });

  it("still requests the summary on mount when the server day differs from the device day", async () => {
    render(<MemosView initialItems={[memo]} initialInboxTotal={1} initialDoneTotal={2} initialTags={[]}
      initialToday={{ range: { createdFrom: "2000-01-01T00:00:00.000Z", createdBefore: "2000-01-02T00:00:00.000Z" }, total: 7 }} />);
    await waitFor(() => expect(readMemoSummary).toHaveBeenCalledTimes(1));
  });

  it("refreshes global counts and tags after saving without changing the selected view", async () => {
    const user = userEvent.setup();
    vi.mocked(readMemoSummary).mockResolvedValue({
      ok: true, totals: { note: 0, inbox: 40, done: 20, today: 35 }, tags: [{ type: "todo", name: "服务端标签", count: 30 }],
    });
    renderView();
    expect(await (await directory(user)).findByRole("button", { name: "筛选随记标签 服务端标签" })).toHaveTextContent("30");
    await user.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "待办" })).toHaveTextContent("40");
    await user.click(screen.getByRole("button", { name: "全部" }));
    const sheet = await compose(user);
    await user.click(within(sheet.getByRole("group", { name: "记录入口" })).getByRole("button", { name: "添加待办" }));
    vi.mocked(syncMemoAction).mockResolvedValueOnce({ ok: true, memo: { ...memo, id: "new" } });
    vi.mocked(readMemoSummary).mockResolvedValue({
      ok: true, totals: { note: 0, inbox: 41, done: 20, today: 36 }, tags: [{ type: "todo", name: "服务端标签", count: 31 }],
    });
    const capture = sheet.getByRole("textbox", { name: "待办事项" });
    await user.type(capture, "新增");
    await user.click(within(capture.closest("section")!).getByRole("button", { name: "添加待办" }));
    await expectComposeClosed();
    await waitFor(() => expect(screen.getByRole("button", { name: "全部" })).toHaveTextContent("61"));
    expect(screen.getByRole("button", { name: "待办" })).toHaveTextContent("41");
    expect(screen.getByRole("button", { name: "全部" })).toHaveAttribute("aria-current", "page");
    expect(readMemoSummary).toHaveBeenCalledTimes(2);
    expect(vi.mocked(readMemos).mock.calls.at(-1)?.[0]).toEqual({ offset: 0 });
  });

  it("refreshes the local-day range and current today list after midnight", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 29, 23, 59, 59, 900));
    renderView();
    await act(async () => window.history.pushState(null, "", "/memos?view=today"));
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    expect(readMemoSummary).toHaveBeenCalledTimes(2);
    expect(vi.mocked(readMemos).mock.calls.at(-1)?.[0]).toEqual({
      createdFrom: new Date(2026, 10, 30).toISOString(),
      createdBefore: new Date(2026, 11, 1).toISOString(), offset: 0,
    });
  });

  it("keeps date and search conditions on today's later pages", async () => {
    vi.useFakeTimers();
    const firstPage = Array.from({ length: 20 }, (_, index) => ({ ...memo, id: `today-${index}` }));
    vi.mocked(readMemos).mockResolvedValue({ ok: true, items: firstPage, total: 21 });
    renderView();
    await act(async () => window.history.pushState(null, "", "/memos?view=today&q=水费"));
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    const firstQuery = vi.mocked(readMemos).mock.calls.at(-1)?.[0];
    vi.mocked(readMemos).mockResolvedValueOnce({ ok: true, items: [{ ...memo, id: "last" }], total: 21 });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "加载更多" })); });
    expect(vi.mocked(readMemos).mock.calls.at(-1)?.[0]).toEqual({ ...(firstQuery as object), offset: 20 });
    expect(firstQuery).toMatchObject({ q: "水费", createdFrom: expect.any(String), createdBefore: expect.any(String) });
    expect(screen.getAllByRole("article")).toHaveLength(21);
  });

  it("does not let a stale sidebar summary overwrite counts after a save", async () => {
    const user = userEvent.setup();
    let finishOld!: (value: Awaited<ReturnType<typeof readMemoSummary>>) => void;
    vi.mocked(readMemoSummary).mockReturnValueOnce(new Promise((resolve) => { finishOld = resolve; }));
    renderView();
    vi.mocked(syncMemoAction).mockResolvedValueOnce({ ok: true, memo });
    vi.mocked(readMemoSummary).mockResolvedValueOnce({ ok: true, totals: { note: 0, inbox: 9, done: 2, today: 8 }, tags: [] });
    await captureTodo(user, "新增");
    await waitFor(() => expect(screen.getByRole("button", { name: "待处理" })).toHaveTextContent("9"));
    await act(async () => { finishOld({ ok: true, totals: { note: 0, inbox: 1, done: 0, today: 1 }, tags: [] }); });
    expect(screen.getByRole("button", { name: "待处理" })).toHaveTextContent("9");
  });

  it.each(["全部随记", "今日记录"])("keeps a processed memo visible in %s", async (label) => {
    const user = userEvent.setup();
    renderView();
    await act(async () => window.history.pushState(null, "", label === "今日记录" ? "/memos?view=today" : "/memos"));
    vi.mocked(readMemos).mockResolvedValueOnce({
      ok: true, items: [{ ...memo, status: "done" }], total: 1,
    });
    await user.click(screen.getByRole("button", { name: "标记已完成" }));
    expect(await screen.findByRole("button", { name: "转回待处理" })).toBeInTheDocument();
    expect(screen.getByText(memo.body)).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: label })).toBeInTheDocument();
    expect(readMemoSummary).toHaveBeenCalledTimes(2);
  });

  it("refreshes sidebar counts and tags after a confirmed delete", async () => {
    const user = userEvent.setup();
    renderView();
    await user.click(screen.getByRole("button", { name: "删除" }));
    vi.mocked(deleteMemoAction).mockResolvedValueOnce({ ok: true });
    vi.mocked(readMemos).mockResolvedValueOnce({ ok: true, items: [], total: 0 });
    vi.mocked(readMemoSummary).mockResolvedValueOnce({
      ok: true, totals: { note: 0, inbox: 0, done: 2, today: 0 }, tags: [],
    });
    await user.click(within(screen.getByRole("dialog", { name: "删除这条随记？" })).getByRole("button", { name: "删除" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "待处理" })).toHaveTextContent("0"));
    expect(within(screen.getByRole("navigation", { name: "主导航" })).getByRole("link", { name: "随记" })).toHaveTextContent(/^随记$/);
    expect(readMemoSummary).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("restores a memo and status counts when processing is rejected", async () => {
    const user = userEvent.setup();
    renderView();
    vi.mocked(setMemoStatusAction).mockResolvedValueOnce({ ok: false, message: "保存失败，请重试" });
    await user.click(screen.getByRole("button", { name: "标记已完成" }));
    expect(await screen.findByText(memo.body)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "待处理" })).toHaveTextContent("1");
    expect(screen.getByRole("button", { name: "已完成" })).toHaveTextContent("2");
  });

  it("filters by an item tag, toggles it off, and clears via the visible filter summary", async () => {
    const user = userEvent.setup();
    renderView();
    await user.click(screen.getByRole("button", { name: "筛选标签 待办" }));
    expect(vi.mocked(readMemos).mock.calls.at(-1)?.[0]).toEqual({ status: "inbox", tag: "待办", offset: 0 });
    expect(screen.getByRole("button", { name: "筛选标签 待办" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "筛选标签 待办" }));
    expect(vi.mocked(readMemos).mock.calls.at(-1)?.[0]).toEqual({ status: "inbox", offset: 0 });
    await user.click(screen.getByRole("button", { name: "筛选标签 待办" }));
    await user.click(screen.getByRole("button", { name: "清除标签筛选" }));
    expect(vi.mocked(readMemos).mock.calls.at(-1)?.[0]).toEqual({ status: "inbox", offset: 0 });
    expect(window.location.search).toBe("?view=inbox");
  });

  it("keeps filters on load more and resets pagination when status changes", async () => {
    const user = userEvent.setup();
    const firstPage = Array.from({ length: 20 }, (_, i) => ({ ...memo, id: `memo-${i}` }));
    const { container } = renderView(firstPage, 21);
    vi.mocked(readMemos).mockResolvedValueOnce({ ok: true, items: firstPage, total: 21 });
    await user.click(screen.getAllByRole("button", { name: "筛选标签 待办" })[0]);
    vi.mocked(readMemos).mockResolvedValueOnce({ ok: true, items: [{ ...memo, id: "last" }], total: 21 });
    await user.click(screen.getByRole("button", { name: "加载更多" }));
    expect(vi.mocked(readMemos).mock.calls.at(-1)?.[0]).toEqual({ status: "inbox", tag: "待办", offset: 20 });
    expect(screen.getAllByRole("article")).toHaveLength(21);
    expect(container.querySelectorAll(".memo-day-group")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "加载更多" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "已完成" }));
    expect(vi.mocked(readMemos).mock.calls.at(-1)?.[0]).toEqual({ status: "done", tag: "待办", offset: 0 });
  });

  it("ignores a previous filter response that arrives after the current results", async () => {
    const user = userEvent.setup();
    let finishOld!: (result: Awaited<ReturnType<typeof readMemos>>) => void;
    vi.mocked(readMemos).mockReturnValueOnce(new Promise((resolve) => { finishOld = resolve; }));
    renderView();
    await user.click(screen.getByRole("button", { name: "筛选标签 待办" }));
    vi.mocked(readMemos).mockResolvedValueOnce({ ok: true, items: [{ ...memo, id: "new", body: "当前结果" }], total: 1 });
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
    vi.mocked(syncMemoAction).mockResolvedValueOnce({ ok: true, memo: { ...memo, id: "unrelated", body: "买菜", tags: [] } });
    const sheet = await compose(user);
    await user.type(sheet.getByRole("textbox", { name: "待办事项" }), "买菜");
    await user.click(sheet.getByRole("button", { name: "添加待办" }));
    await expectComposeClosed();
    await waitFor(() => expect(screen.queryByText("买菜")).not.toBeInTheDocument());
    expect(vi.mocked(readMemos).mock.calls.at(-1)?.[0]).toEqual({ status: "inbox", tag: "待办", offset: 0 });
    await waitFor(() => expect(screen.getByRole("button", { name: "待处理" })).toHaveTextContent("2"));
  });

  it("removes a memo that no longer matches after editing", async () => {
    const user = userEvent.setup();
    renderView();
    await user.click(screen.getByRole("button", { name: "筛选标签 待办" }));
    await user.click(screen.getByRole("button", { name: "编辑" }));
    const dialog = within(screen.getByRole("dialog", { name: "编辑随记" }));
    await user.click(dialog.getByRole("button", { name: "移除标签 待办" }));
    vi.mocked(updateMemoAction).mockResolvedValueOnce({ ok: true, memo: { ...memo, tags: ["临时信息"] } });
    vi.mocked(readMemos).mockResolvedValueOnce({ ok: true, items: [], total: 0 });
    await user.click(dialog.getByRole("button", { name: "保存" }));
    expect(await screen.findByText("没有匹配的随记")).toBeInTheDocument();
    expect(screen.queryByText(memo.body)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "待处理" })).toHaveTextContent("1");
  });

  it("reconciles status changes and undo with the active tag", async () => {
    const user = userEvent.setup();
    renderView();
    await user.click(screen.getByRole("button", { name: "筛选标签 待办" }));
    vi.mocked(readMemos).mockResolvedValueOnce({ ok: true, items: [], total: 0 });
    await user.click(screen.getByRole("button", { name: "标记已完成" }));
    expect(await screen.findByText("没有匹配的随记")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "待处理" })).toHaveTextContent("0");
    const action = vi.mocked(toast).mock.calls[0][1]?.action;
    if (!action || typeof action !== "object" || !("onClick" in action) || typeof action.onClick !== "function") {
      throw new Error("Expected an undo action");
    }
    await act(async () => { action.onClick({} as never); });
    expect(await screen.findByText(memo.body)).toBeInTheDocument();
    expect(setMemoStatusAction).toHaveBeenLastCalledWith(memo.userId, memo.id, "inbox");
    expect(vi.mocked(readMemos).mock.calls.at(-1)?.[0]).toEqual({ status: "inbox", tag: "待办", offset: 0 });
  });
});

describe("MemosView recovery", () => {
  function renderView(items = [memo], total = items.length) {
    return render(<MemosView initialItems={items} initialInboxTotal={total} initialDoneTotal={0} initialTags={[]} />);
  }

  beforeEach(() => {
    vi.resetAllMocks();
    window.localStorage.clear();
    vi.mocked(readMemoSummary).mockReturnValue(new Promise(() => {}));
    vi.mocked(readMemos).mockResolvedValue({ ok: true, items: [memo], total: 1 });
    vi.mocked(setMemoStatusAction).mockResolvedValue({ ok: true, memo: { ...memo, status: "done" } });
  });

  it("keeps the previous records visible while the new filter is pending", async () => {
    const user = userEvent.setup();
    let finish!: (value: Awaited<ReturnType<typeof readMemos>>) => void;
    vi.mocked(readMemos).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    renderView();
    await user.click(screen.getByRole("button", { name: "已完成" }));
    expect(readMemos).toHaveBeenCalledWith({ status: "done", offset: 0 }, memo.userId);
    expect(screen.getByText(memo.body)).toBeVisible();
    expect(document.querySelector(".memo-days")).toHaveAttribute("aria-busy", "true");

    await act(async () => finish({ ok: true, items: [{ ...memo, status: "done", body: "已完成的结果" }], total: 1 }));
    expect(screen.getByText("已完成的结果")).toBeVisible();
    expect(screen.queryByText(memo.body)).not.toBeInTheDocument();
  });

  it("clears previous records and invalidates late GET responses after session expiry", async () => {
    const user = userEvent.setup();
    let finish!: (value: Awaited<ReturnType<typeof readMemos>>) => void;
    vi.mocked(readMemos).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    renderView();
    await user.click(screen.getByRole("button", { name: "已完成" }));
    await act(async () => { window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT, { detail: memo.id })); });
    expect(screen.getByText(memo.body)).toBeVisible();
    await act(async () => { window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT, { detail: memo.userId })); });
    expect(screen.getByRole("button", { name: "重新登录" })).toBeVisible();
    expect(screen.queryByText(memo.body)).not.toBeInTheDocument();
    await act(async () => finish({ ok: true, items: [{ ...memo, status: "done", body: "过期结果" }], total: 1 }));
    expect(screen.queryByText("过期结果")).not.toBeInTheDocument();
  });

  it("shows a failed filter in place without old records and retries the same view", async () => {
    const user = userEvent.setup();
    renderView();
    vi.mocked(readMemos).mockResolvedValueOnce({ ok: false, message: "列表暂时无法读取" });
    await user.click(screen.getByRole("button", { name: "已完成" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("列表暂时无法读取");
    expect(screen.queryByText(memo.body)).not.toBeInTheDocument();
    expect(screen.queryByText("还没有已完成的随记")).not.toBeInTheDocument();

    vi.mocked(readMemos).mockResolvedValueOnce({ ok: true, items: [{ ...memo, status: "done", body: "重试后的已完成记录" }], total: 1 });
    await user.click(screen.getByRole("button", { name: "重试" }));
    expect(await screen.findByText("重试后的已完成记录")).toBeInTheDocument();
    expect(vi.mocked(readMemos).mock.calls.at(-1)?.[0]).toEqual({ status: "done", offset: 0 });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("handles a rejected list request with a safe retryable error", async () => {
    const user = userEvent.setup();
    renderView();
    vi.mocked(readMemos).mockRejectedValueOnce(new Error("upstream implementation detail"));
    await user.click(screen.getByRole("button", { name: "已完成" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("请重试");
    expect(screen.queryByText("upstream implementation detail")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "重试" })).toBeInTheDocument();
  });

  it.each(["failure", "rejection"])("restores a status %s and all counts even if it cannot be reconciled", async (failure) => {
    const user = userEvent.setup();
    renderView();
    if (failure === "rejection") vi.mocked(setMemoStatusAction).mockRejectedValueOnce(new Error("network failure"));
    else vi.mocked(setMemoStatusAction).mockResolvedValueOnce({ ok: false, message: "处理保存失败" });
    vi.mocked(readMemos).mockResolvedValueOnce({ ok: false, message: "列表重读也失败" });
    await user.click(screen.getByRole("button", { name: "标记已完成" }));
    await waitFor(() => expect(readMemos).toHaveBeenCalled());
    expect(await screen.findByText(memo.body)).toBeInTheDocument();
    expect(topbarCount()).toHaveTextContent("共 1 条");
    expect(screen.getByRole("button", { name: "待处理" })).toHaveTextContent("1");
    expect(screen.getByRole("button", { name: "已完成" })).toHaveTextContent(/^已完成 0$/);
  });

  it("does not restore an old-view record into a new filter after a status failure", async () => {
    const user = userEvent.setup();
    let failWrite!: (result: Awaited<ReturnType<typeof setMemoStatusAction>>) => void;
    vi.mocked(setMemoStatusAction).mockReturnValueOnce(new Promise((resolve) => { failWrite = resolve; }));
    renderView();
    await user.click(screen.getByRole("button", { name: "标记已完成" }));
    const done = { ...memo, id: "done", status: "done" as const, body: "另一个视图的记录" };
    vi.mocked(readMemos).mockResolvedValueOnce({ ok: true, items: [done], total: 1 });
    await user.click(screen.getByRole("button", { name: "已完成" }));
    expect(await screen.findByText(done.body)).toBeInTheDocument();
    vi.mocked(readMemos).mockResolvedValueOnce({ ok: false, message: "列表重读失败" });
    await act(async () => { failWrite({ ok: false, message: "处理保存失败" }); });
    expect(screen.getByText(done.body)).toBeInTheDocument();
    expect(screen.queryByText(memo.body)).not.toBeInTheDocument();
    expect(topbarCount()).toHaveTextContent("共 1 条");
  });

  it("keeps loaded records when loading more fails and retries that offset", async () => {
    const user = userEvent.setup();
    const first = Array.from({ length: 20 }, (_, index) => ({ ...memo, id: `memo-${index}` }));
    renderView(first, 21);
    vi.mocked(readMemos).mockResolvedValueOnce({ ok: false, message: "暂时无法加载更多" });
    await user.click(screen.getByRole("button", { name: "加载更多" }));
    expect(screen.getAllByRole("article")).toHaveLength(20);
    vi.mocked(readMemos).mockResolvedValueOnce({ ok: true, items: [{ ...memo, id: "last" }], total: 21 });
    await user.click(screen.getByRole("button", { name: "加载失败，点击重试" }));
    expect(screen.getAllByRole("article")).toHaveLength(21);
    expect(vi.mocked(readMemos).mock.calls.at(-1)?.[0]).toEqual({ status: "inbox", offset: 20 });
  });

  it("invalidates an older background read when an unfiltered edit succeeds", async () => {
    const user = userEvent.setup();
    let finishOld!: (result: Awaited<ReturnType<typeof readMemos>>) => void;
    renderView();
    const added = { ...memo, id: "new", body: "新增的虚构记录" };
    vi.mocked(syncMemoAction).mockResolvedValueOnce({ ok: true, memo: added });
    vi.mocked(readMemos).mockReturnValueOnce(new Promise((resolve) => { finishOld = resolve; }));
    const sheet = await compose(user);
    const capture = sheet.getByRole("textbox", { name: "待办事项" });
    fireEvent.change(capture, { target: { value: added.body } });
    await user.click(sheet.getByRole("button", { name: "添加待办" }));
    await waitFor(() => expect(readMemos).toHaveBeenCalledTimes(1));
    await expectComposeClosed();

    await user.click(within(screen.getByText(memo.body).closest("article")!).getByRole("button", { name: "编辑" }));
    const dialog = within(screen.getByRole("dialog", { name: "编辑随记" }));
    const edited = { ...memo, body: "编辑已经保存的新正文", updatedAt: "2026-11-29T01:00:00.000Z" };
    vi.mocked(updateMemoAction).mockResolvedValueOnce({ ok: true, memo: edited });
    vi.mocked(readMemos).mockResolvedValue({ ok: true, items: [added, edited], total: 2 });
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
    vi.mocked(readMemos).mockResolvedValueOnce({ ok: true, items: records.slice(20, 40), total: records.length });
    await user.click(screen.getByRole("button", { name: "加载更多" }));
    expect(screen.getAllByRole("article")).toHaveLength(40);

    let failPage!: (result: Awaited<ReturnType<typeof readMemos>>) => void;
    vi.mocked(readMemos).mockResolvedValueOnce({ ok: true, items: records.slice(0, 20), total: records.length + 1 });
    vi.mocked(readMemos).mockReturnValueOnce(new Promise((resolve) => { failPage = resolve; }));
    vi.mocked(syncMemoAction).mockResolvedValueOnce({ ok: true, memo: { ...memo, id: "new", body: "新建记录" } });
    await captureTodo(user, "新建记录");
    const more = screen.getByRole("button", { name: "加载更多" });
    await waitFor(() => expect(more).toBeDisabled());
    await user.click(more);
    expect(readMemos).toHaveBeenCalledTimes(3);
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
    vi.mocked(readMemos).mockImplementation(async (input) => {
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
      vi.mocked(syncMemoAction).mockImplementationOnce(async () => {
        records = [added, ...records];
        return { ok: true, memo: added };
      });
      await captureTodo(user, "新建记录");
      await waitFor(() => expect(readMemos).toHaveBeenCalledTimes(3));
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
        return { ok: true, memo: { ...target, status: "done" as const } };
      });
      await user.click(card().getByRole("button", { name: "标记已完成" }));
      if (operation === "undo") {
        const action = vi.mocked(toast).mock.calls.at(-1)?.[1]?.action;
        if (!action || typeof action !== "object" || !("onClick" in action) || typeof action.onClick !== "function") {
          throw new Error("Expected an undo action");
        }
        vi.mocked(setMemoStatusAction).mockImplementationOnce(async () => {
          records = [...records, target];
          return { ok: true, memo: target };
        });
        await act(async () => { action.onClick({} as never); });
      }
    }

    await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(40));
    expect(vi.mocked(readMemos).mock.calls.slice(-2).map(([input]) => input)).toEqual([
      { status: "inbox", offset: 0 }, { status: "inbox", offset: 20 },
    ]);
    expect(screen.getByText("虚构记录-38")).toBeInTheDocument();
    expect(getMemoCache("another-filter")).toBeUndefined();
  });
});

describe("MemosView cache", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(readMemoSummary).mockReturnValue(new Promise(() => {}));
  });

  it("restores cached pages after a view switch and preserves them on background failure", async () => {
    const user = userEvent.setup();
    const records = Array.from({ length: 45 }, (_, index) => ({ ...memo, id: `cached-${index}`, body: `缓存记录-${index}` }));
    render(<MemosView initialItems={records.slice(0, 20)} initialInboxTotal={45} initialDoneTotal={0} initialTags={[]} />);
    vi.mocked(readMemos).mockResolvedValueOnce({ ok: true, items: records.slice(20, 40), total: 45 });
    await user.click(screen.getByRole("button", { name: "加载更多" }));
    vi.mocked(readMemos).mockResolvedValueOnce({ ok: true, items: [], total: 0 });
    await user.click(screen.getByRole("button", { name: "已完成" }));
    let finish!: (value: Awaited<ReturnType<typeof readMemos>>) => void;
    const pending = new Promise<Awaited<ReturnType<typeof readMemos>>>((resolve) => { finish = resolve; });
    vi.mocked(readMemos).mockReturnValue(pending);
    await user.click(screen.getByRole("button", { name: "待处理" }));
    expect(screen.getAllByRole("article")).toHaveLength(40);
    expect(screen.queryByText("加载中…")).not.toBeInTheDocument();
    expect(vi.mocked(readMemos).mock.calls.slice(-2).map(([input]) => input)).toEqual([
      { status: "inbox", offset: 0 }, { status: "inbox", offset: 20 },
    ]);
    await act(async () => finish({ ok: false, message: "后台读取失败" }));
    expect(screen.getAllByRole("article")).toHaveLength(40);
  });

  it("restores a mounted user's cached pages without sharing them with another user", async () => {
    const key = memoCacheKey(memo.userId, { status: "inbox" });
    const cached = { ...memo, body: "仅属于用户 A 的缓存" };
    setStaleMemoCache(key, { items: [cached], total: 22, pages: 2 });
    vi.mocked(readMemos).mockResolvedValue({ ok: false, message: "后台读取失败" });
    const first = render(<MemosView initialItems={[memo]} initialInboxTotal={1} initialDoneTotal={0} initialTags={[]} />);
    expect(screen.getByText(cached.body)).toBeInTheDocument();
    await waitFor(() => expect(readMemos).toHaveBeenCalledTimes(2));
    expect(screen.getByText(cached.body)).toBeInTheDocument();
    first.unmount();
    render(<MemosView userId="user-b" initialItems={[]} initialInboxTotal={0} initialDoneTotal={0} initialTags={[]} />);
    expect(screen.queryByText(cached.body)).not.toBeInTheDocument();
  });

  it("restores a memo cache entry written in the last 30 seconds without refetching", async () => {
    const key = memoCacheKey(memo.userId, { status: "inbox" });
    setMemoCache(key, { items: [{ ...memo, body: "30 秒内写入的缓存" }], total: 22, pages: 2 });
    render(<MemosView initialItems={[memo]} initialInboxTotal={1} initialDoneTotal={0} initialTags={[]} />);
    expect(screen.getByText("30 秒内写入的缓存")).toBeInTheDocument();
    await act(async () => {
      await Promise.resolve();
    });
    expect(readMemos).not.toHaveBeenCalled();
  });
});

describe("MemosView URL", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(readMemoSummary).mockReturnValue(new Promise(() => {}));
    vi.mocked(readMemos).mockResolvedValue({ ok: true, items: [memo], total: 1 });
  });

  it("uses push for views and tags, replace for search, and follows back and forward", async () => {
    const user = userEvent.setup();
    render(<MemosView initialItems={[memo]} initialInboxTotal={1} initialDoneTotal={0} initialTags={[{ type: "todo", name: "待办", count: 1 }]} />);
    const initialLength = window.history.length;
    await user.click(screen.getByRole("button", { name: "已完成" }));
    expect(window.location.search).toBe("?view=done");
    await user.click((await directory(user)).getByRole("button", { name: "筛选随记标签 待办" }));
    expect(new URLSearchParams(window.location.search).get("tag")).toBe("待办");
    expect(window.history.length).toBe(initialLength + 2);
    await setKeyword("水费");
    await waitFor(() => expect(new URLSearchParams(window.location.search).get("q")).toBe("水费"));
    expect(window.history.length).toBe(initialLength + 2);
    await act(async () => window.history.back());
    await waitFor(() => expect(window.location.search).toBe("?view=done"));
    expect(screen.queryByLabelText("清除搜索筛选")).toBeNull();
    expect(screen.queryByLabelText("清除标签筛选")).not.toBeInTheDocument();
    await act(async () => window.history.forward());
    expect(await screen.findByLabelText("清除搜索筛选")).toHaveTextContent("水费");
    expect(screen.getByLabelText("清除标签筛选")).toBeInTheDocument();
  });

  it("keeps a matching nondefault server snapshot without an extra list request", () => {
    window.history.replaceState(null, "", "/memos?view=done&q=水费");
    const initialState = parseMemoUrlState(new URLSearchParams(window.location.search));
    render(<MemosView initialState={initialState} initialItems={[{ ...memo, status: "done" }]} initialTotal={1} initialInboxTotal={9} initialDoneTotal={3} initialTags={[]} />);
    expect(screen.getByRole("heading", { name: "已完成", level: 1 })).toBeInTheDocument();
    expect(screen.getByLabelText("清除搜索筛选")).toHaveTextContent("水费");
    expect(topbarCount()).toHaveTextContent("共 1 条");
    expect(readMemos).not.toHaveBeenCalled();
  });

  it("loads a date deep link with device-local bounds instead of showing an unrelated server page", async () => {
    window.history.replaceState(null, "", "/memos?view=all&date=2026-11-28");
    const initialState = parseMemoUrlState(new URLSearchParams(window.location.search));
    render(<MemosView initialState={initialState} initialReady={false} initialItems={[]} initialTotal={0} initialInboxTotal={9} initialDoneTotal={3} initialTags={[]} />);
    expect(await screen.findByText(memo.body)).toBeInTheDocument();
    const input = vi.mocked(readMemos).mock.calls[0][0] as { createdFrom: string; createdBefore: string };
    expect(new Date(input.createdFrom).getDate()).toBe(28);
    expect(new Date(input.createdFrom).getHours()).toBe(0);
    expect(new Date(input.createdBefore).getDate()).toBe(29);
    expect(readMemos).toHaveBeenCalledTimes(1);
  });
});

describe("MemosView notes and actions", () => {
  const note: Memo = { ...memo, id: "33333333-3333-4333-8333-333333333333", status: "note", body: "值得长期保留的产品灵感" };

  beforeEach(() => {
    vi.resetAllMocks();
    window.localStorage.clear();
    window.history.replaceState(null, "", "/memos");
    vi.mocked(readMemoSummary).mockReturnValue(new Promise(() => {}));
  });

  it("uses chronological compact rows without a density switch or empty toolbar", () => {
    const todo = { ...memo, tags: ["工作", "临时信息", "缴费"], sourceUrl: "https://example.com/" };
    const items = [todo, { ...note, createdAt: "2026-11-28T02:00:00.000Z" }];
    render(<MemosView initialItems={items} initialInboxTotal={1} initialDoneTotal={0} initialNoteTotal={1} initialTags={[]} />);
    expect(screen.queryByRole("group", { name: "视图密度" })).toBeNull();
    expect(document.querySelector(".memo-toolbar")).toBeNull();
    const rows = document.querySelectorAll(".memo-compact-list .memo-compact-row");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent(note.body);
    expect(rows[1]).toHaveTextContent(todo.body);
    rows.forEach(row => {
      expect(row).not.toHaveAttribute("data-layout-id");
      expect(row).not.toHaveAttribute("data-layout");
    });
    expect(screen.getByTitle(todo.body)).toHaveClass("truncate");
    expect(screen.queryByRole("button", { name: "筛选标签 缴费" })).toBeNull();
    expect(within(rows[1] as HTMLElement).getByText("+1")).toBeInTheDocument();
  });

  it("opens safe Markdown by keyboard, copies raw text, closes and filters by tag", async () => {
    const user = userEvent.setup();
    const body = "# 标题\n- 内容\n~~~js\nalert(1)\n~~~\n[文档](https://example.org) [坏](javascript:alert(1))";
    const item = { ...note, body, tags: ["灵感"], sourceUrl: "https://example.com/post" };
    render(<MemosView initialItems={[item]} initialDataset={[item]} initialFetchedAt={Date.now()}
      initialInboxTotal={0} initialDoneTotal={0} initialNoteTotal={1} initialTags={[]} />);
    const trigger = screen.getByRole("button", { name: /查看随记全文/ });
    trigger.focus();
    await user.keyboard("{Enter}");
    const reader = within(screen.getByRole("dialog", { name: "笔记" }));
    expect(reader.getByRole("heading", { level: 1 })).toHaveTextContent("标题");
    expect(reader.getByRole("listitem")).toHaveTextContent("内容");
    expect(reader.getByText("alert(1)").closest("pre")).toBeTruthy();
    expect(reader.getAllByRole("link")).toHaveLength(2);
    expect(reader.getByRole("link", { name: "example.com" })).toHaveAttribute("rel", "noopener noreferrer");
    await user.click(reader.getByRole("button", { name: "复制原文" }));
    expect(await navigator.clipboard.readText()).toBe(body);
    expect(toast).toHaveBeenCalledWith("已复制原文");
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValueOnce(new Error("denied"));
    await user.click(reader.getByRole("button", { name: "复制原文" }));
    expect(toast.error).toHaveBeenCalledWith("复制失败，请手动选择正文复制");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(trigger);
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "关闭" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(trigger);
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "筛选标签 灵感" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "清除标签筛选" })).toHaveTextContent("灵感");
  });

  it("shows pinned rows in an always-visible section ahead of dates without duplication", async () => {
    const pinned = { ...note, pinnedAt: "2026-12-01T01:00:00.000Z", createdAt: "2026-01-01T01:00:00.000Z" };
    render(<MemosView initialItems={[memo, pinned]} initialInboxTotal={1} initialDoneTotal={0} initialNoteTotal={1} initialTags={[]} />);
    const section = screen.getByRole("region", { name: "置顶笔记" });
    expect(section.tagName).toBe("SECTION");
    expect(section.querySelector(".memo-compact-list .memo-compact-row")).toBeTruthy();
    expect(document.querySelector("details")).toBeNull();
    expect(section).toHaveTextContent("1 条");
    const card = within(section).getByText(note.body).closest("article")!;
    expect(card).toBeVisible();
    expect(card).toHaveAttribute("data-pinned", "true");
    expect(screen.getAllByRole("article")).toHaveLength(2);
    expect(screen.getAllByRole("article")[0]).toBe(card);
    expect(screen.getAllByText(note.body)).toHaveLength(1);
    expect(topbarCount()).toHaveTextContent("共 2 条");
    expect(document.querySelector('[data-date="2026-01-01"]')).toBeNull();
  });

  it("uses the server pin time, blocks repeated and conflicting changes and refreshes the list", async () => {
    let finish!: (value: Awaited<ReturnType<typeof setMemoPinnedAction>>) => void;
    vi.mocked(setMemoPinnedAction).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const pinned = { ...note, pinnedAt: "2026-12-01T01:00:00.000Z" };
    vi.mocked(readMemos).mockResolvedValue({ ok: true, items: [pinned, memo], total: 2 });
    render(<MemosView initialItems={[memo, note]} initialInboxTotal={1} initialDoneTotal={0} initialNoteTotal={1} initialTags={[]} />);
    const user = userEvent.setup();
    const pin = screen.getByRole("button", { name: "置顶笔记" });
    await user.dblClick(pin);
    expect(pin).toBeDisabled();
    expect(screen.queryByRole("button", { name: "加入待办" })).not.toBeInTheDocument();
    expect(setMemoPinnedAction).toHaveBeenCalledTimes(1);
    expect(setMemoPinnedAction).toHaveBeenCalledWith(memo.userId, note.id, true);
    await act(async () => finish({ ok: true, memo: pinned }));
    expect(await screen.findByRole("region", { name: "置顶笔记" })).toHaveTextContent(note.body);
    expect(screen.getByRole("button", { name: "取消置顶笔记" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "待办" })).toHaveTextContent("1");
    expect(readMemos).toHaveBeenCalledWith({ offset: 0 }, memo.userId);
  });

  it.each([false, true])("restores pin focus after regrouping without stealing another input's focus (%s)", async (moveFocus) => {
    let finish!: (value: Awaited<ReturnType<typeof setMemoPinnedAction>>) => void;
    vi.mocked(setMemoPinnedAction).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const pinned = { ...note, pinnedAt: "2026-12-01T01:00:00.000Z" };
    vi.mocked(readMemos).mockResolvedValue({ ok: true, items: [pinned], total: 1 });
    render(<MemosView initialItems={[note]} initialInboxTotal={0} initialDoneTotal={0} initialNoteTotal={1} initialTags={[]} />);
    screen.getByRole("button", { name: "置顶笔记" }).focus();
    await userEvent.setup().keyboard("{Enter}");
    const input = screen.getByRole("button", { name: "全局搜索" });
    if (moveFocus) input.focus();
    await act(async () => finish({ ok: true, memo: pinned }));
    expect(screen.getByRole("region", { name: "置顶笔记" })).toHaveTextContent(note.body);
    if (moveFocus) expect(input).toHaveFocus();
    else expect(screen.getByRole("button", { name: "取消置顶笔记" })).toHaveFocus();
  });

  it("retains original content and order after pinning and background refresh both fail", async () => {
    vi.mocked(setMemoPinnedAction).mockRejectedValueOnce(new Error("offline"));
    vi.mocked(readMemos).mockResolvedValue({ ok: false, message: "读取失败" });
    render(<MemosView initialItems={[memo, note]} initialInboxTotal={1} initialDoneTotal={0} initialNoteTotal={1} initialTags={[]} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "置顶笔记" }));
    expect(screen.queryByRole("region", { name: "置顶笔记" })).not.toBeInTheDocument();
    expect(screen.getByText(note.body)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "置顶笔记" })).toBeEnabled();
  });

  it("returns an unpinned note to its original date and removes an empty pinned section", async () => {
    const pinned = { ...note, pinnedAt: "2026-12-01T01:00:00.000Z", createdAt: "2026-01-01T01:00:00.000Z" };
    const unpinned = { ...pinned, pinnedAt: null };
    vi.mocked(setMemoPinnedAction).mockResolvedValue({ ok: true, memo: unpinned });
    vi.mocked(readMemos).mockResolvedValue({ ok: true, items: [memo, unpinned], total: 2 });
    render(<MemosView initialItems={[pinned, memo]} initialInboxTotal={1} initialDoneTotal={0} initialNoteTotal={1} initialTags={[]} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "取消置顶笔记" }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "置顶笔记" })).not.toBeInTheDocument());
    expect(document.querySelector('[data-date="2026-01-01"]')).toHaveTextContent(note.body);
    expect(screen.getAllByRole("article")[0]).toHaveTextContent(memo.body);
    expect(setMemoPinnedAction).toHaveBeenCalledWith(memo.userId, note.id, false);
    expect(screen.getByRole("button", { name: "置顶笔记" })).toHaveFocus();
  });

  it("refreshes every loaded page after pinning a note from the second page", async () => {
    const records = Array.from({ length: 40 }, (_, index) => ({ ...note, id: `memo-${index}`, body: `笔记 ${index}`, pinnedAt: null as string | null, createdAt: new Date(Date.UTC(2026, 10, 28, 1, 40 - index)).toISOString() }));
    let pinned = false;
    vi.mocked(readMemos).mockImplementation(async (input) => {
      const offset = (input as { offset: number }).offset;
      const items = pinned ? [{ ...records[39], pinnedAt: "2026-12-01T01:00:00.000Z" }, ...records.slice(0, 39)] : records;
      return { ok: true, items: items.slice(offset, offset + 20), total: 40 };
    });
    vi.mocked(setMemoPinnedAction).mockImplementation(async () => {
      pinned = true;
      return { ok: true, memo: { ...records[39], pinnedAt: "2026-12-01T01:00:00.000Z" } };
    });
    render(<MemosView initialItems={records.slice(0, 20)} initialTotal={40} initialInboxTotal={0} initialDoneTotal={0} initialNoteTotal={40} initialTags={[]} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "加载更多" }));
    await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(40));
    const last = screen.getByText("笔记 39", { exact: true }).closest("article")!;
    await user.click(within(last).getByRole("button", { name: "置顶笔记" }));
    await waitFor(() => expect(readMemos).toHaveBeenCalledTimes(3));
    expect(vi.mocked(readMemos).mock.calls.slice(-2).map(([input]) => (input as { offset: number }).offset)).toEqual([0, 20]);
    expect(screen.getAllByRole("article")).toHaveLength(40);
    expect(screen.getAllByRole("article")[0]).toHaveTextContent("笔记 39");
  });

  it("completes and reopens a todo while leaving notes and the todo group count unchanged", async () => {
    let current = memo;
    vi.mocked(setMemoStatusAction).mockImplementation(async (_owner, _id, status) => {
      current = { ...current, status: status as Memo["status"], doneAt: status === "done" ? "2026-12-01T00:00:00Z" : null };
      return { ok: true, memo: current };
    });
    vi.mocked(readMemos).mockImplementation(async () => ({ ok: true, items: [note, current], total: 2 }));
    render(<MemosView initialItems={[note, memo]} initialInboxTotal={1} initialDoneTotal={0} initialNoteTotal={1} initialTags={[]} />);
    const user = userEvent.setup();
    const card = () => within(screen.getByText(memo.body).closest("article")!);
    expect(screen.getByRole("heading", { name: "全部随记", level: 1 })).toBeInTheDocument();
    await user.click(card().getByRole("button", { name: "标记已完成" }));
    await waitFor(() => expect(card().getByRole("button", { name: "转回待处理" })).toBeEnabled());
    expect(screen.queryByRole("group", { name: "待办状态" })).toBeNull();
    expect(screen.getByRole("button", { name: "笔记" })).toHaveTextContent("1");
    expect(screen.getByRole("button", { name: "待办" })).toHaveTextContent("0");
    expect(screen.getByRole("button", { name: "全部" })).toHaveTextContent("2");
    await user.click(card().getByRole("button", { name: "转回待处理" }));
    await waitFor(() => expect(card().getByRole("button", { name: "标记已完成" })).toBeEnabled());
    expect(current).toMatchObject({ body: memo.body, tags: memo.tags, createdAt: memo.createdAt, status: "inbox" });
    expect(screen.getByRole("button", { name: "待办" })).toHaveTextContent("1");
    const noteCard = within(screen.getByText(note.body).closest("article")!);
    expect(noteCard.queryByRole("button", { name: /加入待办|标记已完成|转回待处理|转为笔记/ })).not.toBeInTheDocument();
  });

  it("keeps ordinary notes out of the pending list and counts after capture", async () => {
    vi.mocked(readMemos).mockResolvedValue({ ok: true, items: [note, memo], total: 2 });
    vi.mocked(syncMemoAction).mockResolvedValue({ ok: true, memo: note });
    render(<MemosView initialItems={[memo]} initialInboxTotal={1} initialDoneTotal={0} initialTags={[]} />);
    const user = userEvent.setup();
    const sheet = await compose(user);
    await user.type(sheet.getByRole("textbox", { name: "笔记正文" }), note.body);
    await user.click(sheet.getByRole("button", { name: "保存笔记" }));
    await expectComposeClosed();
    await waitFor(() => expect(syncMemoAction).toHaveBeenCalledWith(expect.objectContaining({ body: note.body, tags: [], status: "note" })));
    expect(await screen.findByText(note.body)).toBeInTheDocument();
    // The outbox shows the body before the saved callback bumps the counts; wait for the callback.
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "待办" })).toHaveTextContent("1");
      expect(screen.getByRole("button", { name: "笔记" })).toHaveTextContent("1");
    });
  });

  it("edits a pinned note without sending state or offering conversion", async () => {
    window.history.replaceState(null, "", "/memos?view=note");
    const pinned = { ...note, pinnedAt: "2026-12-01T01:00:00.000Z" };
    vi.mocked(updateMemoAction).mockResolvedValue({ ok: true, memo: pinned });
    vi.mocked(readMemos).mockResolvedValue({ ok: true, items: [pinned], total: 1 });
    render(<MemosView initialItems={[pinned]} initialInboxTotal={0} initialDoneTotal={0} initialNoteTotal={1} initialTags={[]} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "编辑" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "保存" }));
    expect(updateMemoAction).toHaveBeenCalledWith(memo.userId, note.id, { ...content(note), original: content(pinned) });
    expect(setMemoStatusAction).not.toHaveBeenCalled();
    expect(await screen.findByText(note.body)).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "置顶笔记" })).toHaveTextContent(note.body);
    expect(screen.getByRole("button", { name: "笔记" })).toHaveTextContent("1");
    expect(screen.getByRole("button", { name: "待办" })).toHaveTextContent("0");
  });

  it("keeps completion on an ordinary edit without sending state or offering conversion", async () => {
    const completed: Memo = { ...note, status: "done", doneAt: "2026-12-01T00:00:00Z" };
    vi.mocked(updateMemoAction).mockResolvedValueOnce({ ok: true, memo: completed });
    vi.mocked(readMemos).mockResolvedValue({ ok: true, items: [completed], total: 1 });
    render(<MemosView initialItems={[completed]} initialInboxTotal={0} initialDoneTotal={1} initialTags={[]} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "编辑" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.queryByRole("checkbox", { name: "需要行动" })).not.toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "保存" }));
    expect(updateMemoAction).toHaveBeenLastCalledWith(memo.userId, note.id, { ...content(note), original: content(completed) });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "转为笔记" })).not.toBeInTheDocument();
    expect(setMemoStatusAction).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "转回待处理" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "笔记" })).toHaveTextContent("0");
    expect(screen.getByRole("button", { name: "待办" })).toHaveTextContent("0");
  });

  it("keeps note and todo drafts and tags separate across entry and view changes", async () => {
    vi.mocked(readMemos).mockResolvedValue({ ok: true, items: [], total: 0 });
    render(<MemosView initialItems={[]} initialInboxTotal={0} initialDoneTotal={0} initialTags={[]} />);
    const user = userEvent.setup();
    let sheet = await compose(user);
    const entries = within(sheet.getByRole("group", { name: "记录入口" }));
    const noteInput = sheet.getByRole("textbox", { name: "笔记正文" });
    expect(noteInput).toHaveFocus();
    await user.type(noteInput, "笔记草稿");
    await user.type(sheet.getByRole("textbox", { name: "添加随记标签" }), "灵感{Enter}");
    await user.click(entries.getByRole("button", { name: "添加待办" }));
    const todoInput = sheet.getByRole("textbox", { name: "待办事项" });
    expect(todoInput).toHaveValue("");
    expect(todoInput).not.toHaveFocus();
    expect(entries.getByRole("button", { name: "添加待办" })).toHaveFocus();
    expect(sheet.queryByRole("button", { name: "移除标签 灵感" })).not.toBeInTheDocument();
    await user.type(todoInput, "待办草稿");
    await user.type(sheet.getByRole("textbox", { name: "添加随记标签" }), "任务{Enter}");
    await user.click(entries.getByRole("button", { name: "写笔记" }));
    expect(noteInput).toHaveValue("笔记草稿");
    expect(entries.getByRole("button", { name: "写笔记" })).toHaveFocus();
    expect(sheet.getByRole("button", { name: "移除标签 灵感" })).toBeInTheDocument();
    expect(sheet.queryByRole("button", { name: "移除标签 任务" })).not.toBeInTheDocument();
    await closeCompose(user);
    expect(screen.getByRole("button", { name: "写随记" })).toHaveFocus();

    // 待处理视图只开放待办，重新打开时恢复本机草稿与标签。
    await user.click(screen.getByRole("button", { name: "待办" }));
    sheet = await compose(user);
    expect(sheet.queryByRole("group", { name: "记录入口" })).not.toBeInTheDocument();
    const restoredTodo = sheet.getByRole("textbox", { name: "待办事项" });
    await waitFor(() => expect(restoredTodo).toHaveValue("待办草稿"));
    expect(sheet.getByRole("button", { name: "移除标签 任务" })).toBeInTheDocument();
    vi.mocked(syncMemoAction).mockResolvedValueOnce({ ok: true, memo: { ...memo, body: "待办草稿", tags: ["任务"] } });
    await user.click(sheet.getByRole("button", { name: "添加待办" }));
    await waitFor(() => expect(syncMemoAction).toHaveBeenLastCalledWith(expect.objectContaining({ body: "待办草稿", tags: ["任务"], status: "inbox" })));
    await expectComposeClosed();

    await user.click(screen.getByRole("button", { name: "笔记" }));
    sheet = await compose(user);
    await waitFor(() => expect(sheet.getByRole("textbox", { name: "笔记正文" })).toHaveValue("笔记草稿"));
    expect(sheet.getByRole("button", { name: "移除标签 灵感" })).toBeInTheDocument();
  });

  it.each(["inbox", "done"] as const)("uses todo creation in the %s view", async (view) => {
    window.history.replaceState(null, "", `/memos?view=${view}`);
    render(<MemosView initialItems={[]} initialInboxTotal={0} initialDoneTotal={0} initialTags={[]} />);
    const sheet = await compose(userEvent.setup());
    expect(sheet.getByRole("textbox", { name: "待办事项" })).toHaveFocus();
    expect(sheet.queryByRole("textbox", { name: "笔记正文" })).not.toBeInTheDocument();
    expect(sheet.queryByRole("group", { name: "记录入口" })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "需要行动" })).not.toBeInTheDocument();
  });

  it("clears only the saved note draft and leaves the active todo focused", async () => {
    let finish!: (value: Awaited<ReturnType<typeof syncMemoAction>>) => void;
    vi.mocked(syncMemoAction).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    vi.mocked(readMemos).mockResolvedValue({ ok: true, items: [note], total: 1 });
    render(<MemosView initialItems={[]} initialInboxTotal={0} initialDoneTotal={0} initialTags={[]} />);
    const user = userEvent.setup();
    const sheet = await compose(user);
    await user.type(sheet.getByRole("textbox", { name: "笔记正文" }), "保存中的笔记");
    await user.click(sheet.getByRole("button", { name: "保存笔记" }));
    await waitFor(() => expect(syncMemoAction).toHaveBeenCalledTimes(1));
    await expectComposeClosed();
    const reopened = await compose(user);
    const entries = within(reopened.getByRole("group", { name: "记录入口" }));
    await user.click(entries.getByRole("button", { name: "添加待办" }));
    const todo = reopened.getByRole("textbox", { name: "待办事项" });
    await user.type(todo, "另一份待办草稿");
    await act(async () => { finish({ ok: true, memo: note }); });
    expect(todo).toHaveValue("另一份待办草稿");
    expect(todo).toHaveFocus();
    await user.click(entries.getByRole("button", { name: "写笔记" }));
    expect(reopened.getByRole("textbox", { name: "笔记正文" })).toHaveValue("");
  });

  it.each(["inbox", "done"] as const)("restores the %s todo and counts after a completion change fails", async (status) => {
    window.history.replaceState(null, "", "/memos?view=" + status);
    const record: Memo = { ...note, status };
    vi.mocked(setMemoStatusAction).mockResolvedValue({ ok: false, message: "待办状态未保存，请重试" });
    vi.mocked(readMemos).mockResolvedValue({ ok: false, message: "读取失败" });
    render(<MemosView initialItems={[record]} initialInboxTotal={status === "inbox" ? 1 : 0} initialDoneTotal={status === "done" ? 1 : 0} initialTags={[]} />);
    await userEvent.setup().click(screen.getByRole("button", { name: status === "inbox" ? "标记已完成" : "转回待处理" }));
    expect(await screen.findByText(note.body)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: status === "inbox" ? "待处理" : "已完成" })).toHaveTextContent("1");
    expect(screen.getByRole("button", { name: "笔记" })).toHaveTextContent("0");
  });
});

describe("in-memory memos", () => {
  beforeEach(() => vi.clearAllMocks());

  it("restores in-memory results on back and forward without reading", async () => {
    const user = userEvent.setup();
    const done = { ...memo, id: "done", status: "done" as const, body: "完成的记录" };
    render(<MemosView initialItems={[memo]} initialDataset={[memo, done]} initialFetchedAt={Date.now()}
      initialInboxTotal={1} initialDoneTotal={1} initialTags={[]} />);
    await user.click(screen.getByRole("button", { name: "已完成" }));
    expect(screen.getByText(done.body)).toBeVisible();
    await act(async () => window.history.back());
    expect(await screen.findByText(memo.body)).toBeVisible();
    expect(screen.queryByText(done.body)).toBeNull();
    await act(async () => window.history.forward());
    expect(await screen.findByText(done.body)).toBeVisible();
    expect(screen.queryByText(memo.body)).toBeNull();
    for (const read of [readMemos, readMemoDataset, readMemoSummary, readMemoDays]) expect(read).not.toHaveBeenCalled();
  });

  it("browses five views, pages, searches, filters and picks a day without reads", async () => {
    const user = userEvent.setup();
    const items = Array.from({ length: 21 }, (_, i) => ({ ...memo, id: String(i), body: "record-" + i, createdAt: new Date().toISOString() }));
    render(<MemosView initialItems={[]} initialDataset={items} initialFetchedAt={Date.now()}
      initialInboxTotal={21} initialDoneTotal={0} initialTags={[]} />);
    await user.click(screen.getByRole("button", { name: "加载更多" }));
    expect(screen.getAllByText(/^record-/)).toHaveLength(21);
    for (const name of ["笔记", "待办", "已完成", "全部", "待办", "待处理"]) {
      await user.click(screen.getByRole("button", { name }));
    }
    expect(screen.getAllByText(/^record-/)).toHaveLength(20);
    await setKeyword("record-20");
    expect(screen.getAllByText(/^record-/)).toHaveLength(1);
    await user.click(screen.getByLabelText("清除搜索筛选"));
    await user.click((await directory(user)).getByRole("button", { name: "筛选随记标签 待办" }));
    await user.click(screen.getByRole("button", { name: "选择日期" }));
    await user.click(await screen.findByRole("button", { name: /日，待办 21/ }));
    expect(screen.getByRole("button", { name: "清除日期筛选" })).toBeInTheDocument();
    for (const read of [readMemos, readMemoDataset, readMemoSummary, readMemoDays]) expect(read).not.toHaveBeenCalled();
  });

  it("keeps the current filter visible until overflow pagination resolves", async () => {
    const note = { ...memo, id: "note", status: "note" as const, body: "保留本页" };
    let finish!: (result: Awaited<ReturnType<typeof readMemoDataset>>) => void;
    vi.mocked(readMemoDataset).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    vi.mocked(readMemos).mockReturnValueOnce(new Promise(() => {}));
    vi.mocked(readMemoSummary).mockReturnValueOnce(new Promise(() => {}));
    render(<MemosView initialItems={[memo]} initialDataset={[memo, note]} initialFetchedAt={Date.now() - 31000}
      initialInboxTotal={1} initialDoneTotal={0} initialTags={[]} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "笔记" }));
    await act(async () => finish({ ok: true, items: null, fetchedAt: Date.now() }));
    expect(screen.getByText(note.body)).toBeInTheDocument();
    expect(readMemos).toHaveBeenCalledExactlyOnceWith({ status: "note", offset: 0 }, memo.userId);
    expect(readMemoSummary).toHaveBeenCalledTimes(1);
  });

  it("renders a queued memo only once when the dataset already contains its id", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const queued = await addLocalMemo(memo.userId, { body: "队列记录", tags: [], status: "inbox" });
    render(<MemosView initialItems={[]} initialDataset={[queued]} initialFetchedAt={Date.now()}
      initialInboxTotal={1} initialDoneTotal={0} initialTags={[]} />);
    await screen.findByText("仅保存在此设备 · 等待同步");
    expect(screen.getAllByText("队列记录")).toHaveLength(1);
  });

  it("applies a status write without a read", async () => {
    vi.mocked(setMemoStatusAction).mockResolvedValue({ ok: true, memo: { ...memo, status: "done" } });
    vi.mocked(readMemoDataset).mockResolvedValue({ ok: true, items: [{ ...memo, status: "done" }], fetchedAt: Date.now() + 100 });
    render(<MemosView initialItems={[memo]} initialDataset={[memo]} initialFetchedAt={Date.now()}
      initialInboxTotal={1} initialDoneTotal={0} initialTags={[]} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "标记已完成" }));
    await waitFor(() => expect(screen.queryByText(memo.body)).not.toBeInTheDocument());
    expect(readMemoDataset).not.toHaveBeenCalled();
    expect(readMemos).not.toHaveBeenCalled();
    expect(readMemoSummary).not.toHaveBeenCalled();
  });
});

it("refreshes the cloud copy without losing a conflicting local edit", async () => {
  vi.clearAllMocks();
  const user = userEvent.setup();
  const remote = { ...memo, body: "另一个窗口已经修改正文" };
  vi.mocked(updateMemoAction).mockResolvedValueOnce({ ok: false, conflict: true, message: "版本冲突，请先复制当前输入" });
  vi.mocked(readMemoDataset).mockResolvedValueOnce({ ok: true, items: [remote], fetchedAt: Date.now() + 5000 });
  render(<MemosView initialItems={[memo]} initialDataset={[memo]} initialFetchedAt={Date.now()}
    initialInboxTotal={1} initialDoneTotal={0} initialTags={[]} />);
  await user.click(screen.getByRole("button", { name: "编辑" }));
  const editor = within(screen.getByRole("dialog", { name: "编辑随记" }));
  fireEvent.change(editor.getByLabelText("标题（可选）"), { target: { value: "本页仅新增标题" } });
  await user.click(editor.getByRole("button", { name: "保存" }));
  expect(updateMemoAction).toHaveBeenCalledWith(memo.userId, memo.id, {
    ...content(memo), title: "本页仅新增标题", original: content(memo),
  });
  expect(editor.getByRole("alert")).toHaveTextContent("请先复制当前输入");
  expect(editor.getByLabelText("标题（可选）")).toHaveValue("本页仅新增标题");
  expect(editor.getByLabelText("正文")).toHaveValue(memo.body);
  expect(await screen.findByText(remote.body)).toBeVisible();
  await user.keyboard("{Escape}");
  expect(screen.getByRole("dialog", { name: "放弃未保存的修改？" })).toBeVisible();
});

describe("local memo mutations", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => {
    for (const read of [readMemoDataset, readMemoSummary, readMemos]) expect(read).not.toHaveBeenCalled();
  });

  function local(items: Memo[]) {
    render(<MemosView initialItems={items} initialDataset={items} initialFetchedAt={Date.now()}
      initialInboxTotal={items.length} initialDoneTotal={0} initialTags={[]} />);
    return userEvent.setup();
  }

  it("tracks pin and todo changes in the open reader", async () => {
    window.history.replaceState(null, "", "/memos");
    const note = { ...memo, id: "note", status: "note" as const, body: "读书" };
    const user = local([note, memo]);
    vi.mocked(setMemoPinnedAction).mockResolvedValueOnce({ ok: true, memo: { ...note, pinnedAt: memo.createdAt } });
    vi.mocked(setMemoStatusAction).mockResolvedValueOnce({ ok: true, memo: { ...memo, status: "done" } })
      .mockResolvedValueOnce({ ok: true, memo });
    await user.click(screen.getByText(note.body));
    const reader = within(screen.getByRole("dialog"));
    await user.click(reader.getByRole("button", { name: "置顶" }));
    expect(reader.getByRole("button", { name: "取消置顶" })).toBeEnabled();
    await user.keyboard("{Escape}");
    await user.click(screen.getByText(memo.body));
    const todo = within(screen.getByRole("dialog"));
    await user.click(todo.getByRole("button", { name: "标记已完成" }));
    expect(todo.getByText("已完成待办")).toBeVisible();
    await user.click(todo.getByRole("button", { name: "转回待处理" }));
    expect(todo.getByRole("button", { name: "标记已完成" })).toBeEnabled();
  });

  it("closes the reader when a todo leaves the inbox", async () => {
    const user = local([memo]);
    vi.mocked(setMemoStatusAction).mockResolvedValueOnce({ ok: true, memo: { ...memo, status: "done" } });
    await user.click(screen.getByText(memo.body));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "标记已完成" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("switches to the editor and requires confirmation before deleting from the reader", async () => {
    const user = local([memo]);
    const edited = { ...memo, body: "新正文" };
    vi.mocked(updateMemoAction).mockResolvedValueOnce({ ok: true, memo: edited });
    vi.mocked(deleteMemoAction).mockResolvedValueOnce({ ok: true });
    await user.click(screen.getByText(memo.body));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "编辑" }));
    const editor = within(screen.getByRole("dialog"));
    fireEvent.change(editor.getByLabelText("正文"), { target: { value: edited.body } });
    await user.click(editor.getByRole("button", { name: "保存" }));
    await user.click(screen.getByText(edited.body));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "删除" }));
    expect(deleteMemoAction).not.toHaveBeenCalled();
    const confirm = within(screen.getByRole("dialog", { name: "删除这条随记？" }));
    await user.click(confirm.getByRole("button", { name: "删除" }));
    expect(deleteMemoAction).toHaveBeenCalledWith(memo.userId, memo.id);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText(edited.body)).toBeNull();
  });

  it("keeps all edited fields in the dialog through a delayed failure and retry", async () => {
    const user = local([memo]);
    let finish!: (result: Awaited<ReturnType<typeof updateMemoAction>>) => void;
    vi.mocked(updateMemoAction).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    await user.click(screen.getByRole("button", { name: "编辑" }));
    const dialog = within(screen.getByRole("dialog", { name: "编辑随记" }));
    const input = { title: null, body: "保留新正文", sourceUrl: "https://example.org/", tags: ["临时信息"] };
    fireEvent.change(dialog.getByLabelText("正文"), { target: { value: input.body } });
    fireEvent.change(dialog.getByLabelText("来源链接"), { target: { value: input.sourceUrl } });
    await user.click(dialog.getByRole("button", { name: "移除标签 待办" }));
    await user.click(dialog.getByRole("button", { name: "保存" }));
    expect(dialog.getByRole("button", { name: "保存中" })).toBeDisabled();
    expect(dialog.getByRole("button", { name: "取消" })).toBeDisabled();
    expect(screen.getByText(memo.body)).toBeVisible();
    await act(async () => finish({ ok: false, message: "无法保存" }));
    expect(screen.getByText(memo.body)).toBeVisible();
    expect(dialog.getByRole("alert")).toHaveTextContent("无法保存");
    expect(toast.error).toHaveBeenCalledWith("无法保存");
    const retry = within(screen.getByRole("dialog", { name: "编辑随记" }));
    expect(retry.getByLabelText("正文")).toHaveValue(input.body);
    expect(retry.getByLabelText("来源链接")).toHaveValue(input.sourceUrl);
    expect(retry.getByRole("button", { name: "移除标签 临时信息" })).toBeVisible();
    vi.mocked(updateMemoAction).mockResolvedValueOnce({ ok: true, memo: { ...memo, ...input, body: "服务端正文" } });
    await user.click(retry.getByRole("button", { name: "保存" }));
    expect(updateMemoAction).toHaveBeenLastCalledWith(memo.userId, memo.id, { ...input, original: content(memo) });
    expect(screen.getByText("服务端正文")).toBeVisible();
  });

  it("keeps unsaved edits available for copying when authentication expires", async () => {
    const user = local([memo]);
    vi.mocked(updateMemoAction).mockResolvedValueOnce({ ok: false, code: "UNAUTHENTICATED", message: "未登录" });
    await user.click(screen.getByRole("button", { name: "编辑" }));
    fireEvent.change(screen.getByLabelText("正文"), { target: { value: "珍贵的编辑内容" } });
    await user.click(screen.getByRole("button", { name: "保存" }));
    expect(screen.getByLabelText("正文")).toHaveValue("珍贵的编辑内容");
    expect(toast.error).toHaveBeenCalledWith("登录状态已失效", expect.objectContaining({ id: "session-expired" }));
  });

  it("keeps the second completion when the first fails, then undoes the second", async () => {
    const second = { ...memo, id: "second", body: "第二条" };
    let fail!: (result: Awaited<ReturnType<typeof setMemoStatusAction>>) => void;
    vi.mocked(setMemoStatusAction).mockReturnValueOnce(new Promise(resolve => { fail = resolve; }))
      .mockResolvedValueOnce({ ok: true, memo: { ...second, status: "done" } })
      .mockResolvedValueOnce({ ok: true, memo: second });
    const user = local([memo, second]);
    for (const item of [memo, second]) {
      await user.click(within(screen.getByText(item.body).closest("article")!).getByRole("button", { name: "标记已完成" }));
      expect(screen.queryByText(item.body)).toBeNull();
    }
    await act(async () => fail({ ok: false, message: "保存失败" }));
    expect(screen.getByText(memo.body)).toBeVisible();
    expect(screen.queryByText(second.body)).toBeNull();
    expect(toast.error).toHaveBeenCalled();
    const action = vi.mocked(toast).mock.calls.at(-1)?.[1]?.action;
    if (!action || typeof action !== "object" || !("onClick" in action) || typeof action.onClick !== "function") throw Error("缺少撤销");
    await act(async () => { action.onClick({} as never); });
    expect(screen.getByText(second.body)).toBeVisible();
  });

  it("pins and unpins with focus recovery and restores failed pins", async () => {
    const note = { ...memo, status: "note" as const };
    window.history.replaceState(null, "", "/memos?view=note");
    const user = local([note]);
    vi.mocked(setMemoPinnedAction)
      .mockResolvedValueOnce({ ok: true, memo: { ...note, pinnedAt: new Date().toISOString() } })
      .mockResolvedValueOnce({ ok: true, memo: note })
      .mockRejectedValueOnce(new Error("offline"));
    await user.click(screen.getByRole("button", { name: "置顶笔记" }));
    expect(screen.getByRole("button", { name: "取消置顶笔记" })).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "取消置顶笔记" }));
    await user.click(screen.getByRole("button", { name: "置顶笔记" }));
    expect(screen.getByRole("button", { name: "置顶笔记" })).toBeEnabled();
    expect(toast.error).toHaveBeenCalled();
  });

  it("edits, restores failed deletion, confirms deletion and inserts a synced todo", async () => {
    const user = local([memo]);
    const edited = { ...memo, body: "改后" };
    vi.mocked(updateMemoAction).mockResolvedValueOnce({ ok: true, memo: edited });
    await user.click(screen.getByRole("button", { name: "编辑" }));
    const dialog = within(screen.getByRole("dialog", { name: "编辑随记" }));
    fireEvent.change(dialog.getByRole("textbox", { name: "正文" }), { target: { value: edited.body } });
    await user.click(dialog.getByRole("button", { name: "保存" }));
    vi.mocked(deleteMemoAction).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ ok: true });
    for (let i = 0; i < 2; i++) {
      expect(screen.getByText(edited.body)).toBeVisible();
      await user.click(screen.getByRole("button", { name: "删除" }));
      await user.click(within(screen.getByRole("dialog", { name: "删除这条随记？" })).getByRole("button", { name: "删除" }));
    }
    expect(screen.queryByText(edited.body)).toBeNull();
    expect(toast.error).toHaveBeenCalled();
    vi.mocked(syncMemoAction).mockResolvedValueOnce({ ok: true, memo: { ...memo, id: "new", body: "同步后" } });
    await captureTodo(user, "新待办");
    expect(await screen.findByText("同步后")).toBeVisible();
  });

  it("extracts and confirms optional title in MemoEditDialog and copies only body in MemoReaderDialog", async () => {
    const titled: Memo = {
      ...memo,
      status: "note",
      title: "初始标题",
      body: "# 原始 Markdown 正文\n\n记录项目发布前的核心核对步骤",
    };
    window.history.replaceState(null, "", "/memos?view=note");
    const user = local([titled]);

    await user.click(screen.getByRole("button", { name: "查看随记全文：初始标题" }));
    const reader = within(screen.getByRole("dialog"));
    const titleHeading = reader.getByRole("heading", { level: 3, name: "初始标题" });
    const readerTag = reader.getByRole("button", { name: "筛选标签 待办" });
    const markdownHeading = reader.getByRole("heading", { level: 1, name: "原始 Markdown 正文" });
    expect(titleHeading).toBeVisible();
    expect(readerTag.compareDocumentPosition(markdownHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.click(reader.getByRole("button", { name: "复制原文" }));
    expect(await navigator.clipboard.readText()).toBe(titled.body);

    await user.click(reader.getByRole("button", { name: "编辑" }));
    const dialog = within(screen.getByRole("dialog", { name: "编辑随记" }));
    const titleInput = dialog.getByLabelText("标题（可选）");
    expect(titleInput).toHaveValue("初始标题");

    await user.click(dialog.getByRole("button", { name: "AI 提取" }));
    expect(screen.getByRole("dialog", { name: "覆盖当前标题" })).toBeVisible();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "覆盖当前标题" })).toBeNull();
    expect(titleInput).toHaveValue("初始标题");
    expect(generateTitleAction).not.toHaveBeenCalled();

    let finish!: (value: { ok: true; value: string }) => void;
    vi.mocked(generateTitleAction).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    await user.click(dialog.getByRole("button", { name: "AI 提取" }));
    await user.click(within(screen.getByRole("dialog", { name: "覆盖当前标题" })).getByRole("button", { name: "覆盖" }));
    expect(generateTitleAction).toHaveBeenCalledWith(memo.userId, { kind: "memo", content: titled.body });
    expect(dialog.getByRole("button", { name: "提取中…" })).toBeDisabled();
    expect(titleInput).toBeDisabled();
    expect(dialog.getByRole("button", { name: "保存" })).toBeDisabled();

    await act(async () => finish({ ok: true, value: "发布前核心核对" }));
    expect(titleInput).toHaveValue("发布前核心核对");
    expect(toast.success).toHaveBeenCalledWith("已提取标题");

    const updated = { ...titled, title: "发布前核心核对" };
    vi.mocked(updateMemoAction).mockResolvedValueOnce({ ok: true, memo: updated });
    await user.click(dialog.getByRole("button", { name: "保存" }));
    expect(updateMemoAction).toHaveBeenLastCalledWith(memo.userId, titled.id, {
      title: "发布前核心核对",
      body: titled.body,
      sourceUrl: null,
      tags: titled.tags,
      original: content(titled),
    });
    expect(screen.getByRole("button", { name: "查看随记全文：发布前核心核对" })).toBeVisible();
  });

  it("closes MemoEditDialog on backdrop click when clean and confirms when dirty", async () => {
    const item: Memo = { ...memo, id: "memo-edit-backdrop", status: "note", body: "原始正文" };
    window.history.replaceState(null, "", "/memos?view=note");
    const user = local([item]);

    await user.click(screen.getByRole("button", { name: "查看随记全文：原始正文" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "编辑" }));
    const cleanDialog = screen.getByRole("dialog", { name: "编辑随记" });
    fireEvent.pointerDown(cleanDialog);
    fireEvent.click(cleanDialog);
    expect(screen.queryByRole("dialog", { name: "编辑随记" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "查看随记全文：原始正文" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "编辑" }));
    const dirtyDialog = screen.getByRole("dialog", { name: "编辑随记" });
    await user.type(within(dirtyDialog).getByLabelText("正文"), "补充内容");
    fireEvent.pointerDown(dirtyDialog);
    fireEvent.click(dirtyDialog);
    expect(screen.getByRole("dialog", { name: "放弃未保存的修改？" })).toBeVisible();

    await user.click(within(screen.getByRole("dialog", { name: "放弃未保存的修改？" })).getByRole("button", { name: "继续编辑" }));
    expect(screen.queryByRole("dialog", { name: "放弃未保存的修改？" })).toBeNull();
    expect(within(dirtyDialog).getByLabelText("正文")).toHaveValue("原始正文补充内容");

    fireEvent.pointerDown(dirtyDialog);
    fireEvent.click(dirtyDialog);
    await user.click(within(screen.getByRole("dialog", { name: "放弃未保存的修改？" })).getByRole("button", { name: "放弃" }));
    expect(screen.queryByRole("dialog", { name: "编辑随记" })).toBeNull();
  });
});

describe("MemoEditDialog timeout recovery", () => {
  it("recovers from a hung save request after timeout while preserving edited text", async () => {
    const item: Memo = { ...memo, id: "memo-timeout", status: "note", body: "原始内容" };
    window.history.replaceState(null, "", "/memos?view=note");
    vi.mocked(readMemoSummary).mockReturnValue(new Promise(() => {}));
    vi.mocked(readMemos).mockResolvedValue({ ok: true, items: [item], total: 1 });
    render(
      <MemosView
        initialItems={[item]}
        initialTotal={1}
        initialInboxTotal={0}
        initialDoneTotal={0}
        initialTags={[]}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "查看随记全文：原始内容" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "编辑" }));
    const dialog = screen.getByRole("dialog", { name: "编辑随记" });
    const textarea = within(dialog).getByLabelText("正文");
    fireEvent.change(textarea, { target: { value: "长文本编辑后的珍贵内容" } });

    vi.useFakeTimers();
    try {
      vi.mocked(updateMemoAction).mockReturnValueOnce(new Promise(() => {}));
      fireEvent.click(within(dialog).getByRole("button", { name: "保存" }));
      expect(within(dialog).getByRole("button", { name: "保存中" })).toBeDisabled();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(MEMO_SAVE_TIMEOUT_MS);
      });

      expect(within(dialog).getByRole("button", { name: "保存" })).toBeEnabled();
      expect(within(dialog).getByLabelText("正文")).toHaveValue("长文本编辑后的珍贵内容");
      expect(within(dialog).getByRole("alert")).toHaveTextContent("保存超时，请检查网络后重试");
    } finally {
      vi.useRealTimers();
    }
  });
});
