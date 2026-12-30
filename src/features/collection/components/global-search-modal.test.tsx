import { startNavigationProgress } from "@/components/navigation-progress";
import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import type { Bookmark } from "@/server/db/bookmarks";
import type { Memo } from "@/server/db/memos";
import { notifyFailure } from "@/lib/action-feedback";
import { readMemos } from "@/features/memos/reads";
import { getCachedMemoDataset, useMemoDataset } from "@/features/memos/components/use-memo-dataset";
import { clearMemoCache } from "@/features/memos/components/memo-cache";
import { readBookmarks } from "../reads";
import { clearCollectionCache } from "./collection-cache";
import { getCachedCollectionDataset, useCollectionDataset } from "./use-collection-dataset";
import { CollectionShell } from "./collection-shell";
import { GlobalSearchModal } from "./global-search-modal";

const push = vi.hoisted(() => vi.fn());
vi.mock("@/components/navigation-progress", () => ({ startNavigationProgress: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }), usePathname: () => "/sites", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("../reads", () => ({ readBookmarks: vi.fn() }));
vi.mock("@/features/memos/reads", () => ({ readMemos: vi.fn() }));
vi.mock("@/lib/action-feedback", () => ({ notifyFailure: vi.fn() }));
vi.mock("@/features/sites/actions", () => ({}));
vi.mock("@/features/settings/components/settings-dialog", () => ({ SettingsDialog: () => null }));

const userId = "owner";
const page = { ok: true as const, items: [], total: 0, page: 1, pageSize: 12 };
const memo: Memo = {
  id: "memo", userId, title: null, body: "test 随记", status: "note", tags: [], sourceUrl: null,
  doneAt: null, pinnedAt: null, createdAt: "2026-12-14", updatedAt: "2026-12-14",
};
function bookmark(kind: "site" | "skill" | "prompt" | "term", id: string): Bookmark {
  return { kind, id, title: "test " + id, url: "https://example.org/" + id,
    tags: [], meta: {}, createdAt: id, updatedAt: id, externalId: null, folderId: null,
    summary: null, note: null, siteName: null, faviconUrl: null, coverUrl: null };
}
function setup(current: "site" | "skill" | "prompt" | "term" | "memos") {
  const onSearch = vi.fn();
  const onClose = vi.fn();
  render(<GlobalSearchModal userId={userId} current={current} onSearch={onSearch} onClose={onClose} />);
  return { onSearch, onClose, user: userEvent.setup() };
}

beforeEach(() => {
  vi.clearAllMocks();
  clearMemoCache();
  clearCollectionCache();
  vi.mocked(readBookmarks).mockResolvedValue(page);
  vi.mocked(readMemos).mockResolvedValue(page);
});

it("opens from slash, command or control K, respects editable focus and closes with Escape", async () => {
  const user = userEvent.setup();
  render(<CollectionShell sidebar={{ kind: "site", userId, email: "test@example.org", settings: { displayName: null, avatarUrl: null },
    folders: [], tags: [], tag: null, folder: null, stats: { total: 0, thisWeek: 0 }, unfiledCount: 0,
    onFolder: vi.fn(), onTag: vi.fn() }} onRoot={vi.fn()} path={[]} onSearch={vi.fn()}
    primary={{ label: "新增收藏", icon: null, onClick: vi.fn() }}><input aria-label="编辑" /></CollectionShell>);
  const field = screen.getByLabelText("编辑");
  field.focus();
  await user.keyboard("/{Meta>}k{/Meta}");
  expect(field).toHaveValue("/k");
  field.blur();
  fireEvent.keyDown(document, { key: "/", isComposing: true });
  expect(screen.queryByRole("dialog")).toBeNull();
  for (const keys of ["/", "{Meta>}k{/Meta}", "{Control>}k{/Control}"]) {
    await user.keyboard(keys);
    expect(await screen.findByRole("searchbox")).toHaveFocus();
    expect(screen.getByRole("tab", { name: "网站" })).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  }
});

it("allows keyboard switching between scopes without losing focus or the search term", async () => {
  const { user } = setup("site");
  const field = screen.getByRole("searchbox");
  await user.type(field, "test");
  const tab = screen.getByRole("tab", { name: "网站" });
  tab.focus();
  for (const [key, name] of [["ArrowRight", "Skills"], ["Home", "全部"], ["ArrowLeft", "随记"], ["End", "随记"]]) {
    await user.keyboard("{" + key + "}");
    const selected = screen.getByRole("tab", { name });
    expect(selected).toHaveFocus();
    expect(selected).toHaveAttribute("aria-selected", "true");
    expect(screen.getAllByRole("tab").filter(node => node.tabIndex === 0)).toEqual([selected]);
    expect(field).toHaveValue("test");
  }
});

it("searches all five first-render datasets locally, caps groups and opens the selected list", async () => {
  const seed = { userId, initialFetchedAt: Date.now() };
  renderHook(() => useCollectionDataset({ ...seed, initialDataset: [bookmark("term", "term")] }, "term"));
  const sites = Array.from({ length: 7 }, (_, i) => bookmark("site", String(i)));
  const skills = [bookmark("skill", "skill")];
  const notes = [memo];
  renderHook(() => useCollectionDataset({ ...seed, initialDataset: [bookmark("prompt", "prompt")] }, "prompt"));
  renderHook(() => useCollectionDataset({ ...seed, initialDataset: sites }, "site"));
  renderHook(() => useCollectionDataset({ ...seed, initialDataset: skills }, "skill"));
  renderHook(() => useMemoDataset({ ...seed, initialDataset: notes }));
  const { user, onSearch, onClose } = setup("skill");
  expect(screen.getByRole("tab", { name: "Skills" })).toHaveAttribute("aria-selected", "true");
  const field = screen.getByRole("searchbox");
  await user.type(field, "test");
  await user.click(screen.getByRole("tab", { name: "全部" }));
  expect(field).toHaveValue("test");
  const links = await screen.findAllByRole("link");
  expect(links).toHaveLength(5);
  expect(links[0]).toHaveAttribute("target", "_blank");
  expect(links[0]).toHaveAttribute("rel", "noopener noreferrer");
  expect(screen.getByRole("heading", { name: "网站 7" })).toBeVisible();
  expect(screen.getByRole("button", { name: "在网站列表查看全部结果" })).toHaveTextContent("查看全部");
  expect(screen.getByRole("button", { name: /test term/ })).toBeVisible();
  expect(screen.getByRole("button", { name: /test prompt/ })).toBeVisible();
  expect(screen.getByRole("button", { name: memo.body })).toBeVisible();
  expect(readBookmarks).not.toHaveBeenCalled();
  expect(readMemos).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: /test skill/ }));
  expect(onSearch).toHaveBeenCalledWith("test");
  expect(onClose).toHaveBeenCalled();
});

it("never reuses another user's cache and reads the requested scopes with the current identity", async () => {
  const seed = { userId: "other", initialFetchedAt: Date.now(), initialDataset: [{ ...memo, userId: "other" }] };
  renderHook(() => useMemoDataset(seed));
  const { user } = setup("memos");
  expect(screen.getByRole("tab", { name: "随记" })).toHaveAttribute("aria-selected", "true");
  await user.type(screen.getByRole("searchbox"), "test");
  await user.click(screen.getByRole("tab", { name: "全部" }));
  expect(await screen.findByText("没有匹配的结果")).toBeVisible();
  expect(readMemos).toHaveBeenCalledWith({ q: "test", offset: 0 }, userId);
  for (const kind of ["site", "skill", "prompt", "term"]) {
    expect(readBookmarks).toHaveBeenCalledWith(expect.objectContaining({
      kind, q: "test", sort: kind === "site" ? "recent" : "updated", page: 1, pageSize: 12, expectedUserId: userId,
    }));
  }
  expect(screen.queryByRole("button", { name: memo.body })).toBeNull();
});

it("discards late responses and supports arrow selection and Enter across scopes", async () => {
  let resolve!: (value: Awaited<ReturnType<typeof readBookmarks>>) => void;
  vi.mocked(readBookmarks).mockReturnValueOnce(new Promise(done => { resolve = done; }));
  vi.mocked(readMemos).mockResolvedValue({ ok: true, items: [memo, { ...memo, id: "2", body: "test 2" }], total: 2 });
  const { user } = setup("site");
  await user.type(screen.getByRole("searchbox"), "test &");
  await waitFor(() => expect(readBookmarks).toHaveBeenCalledTimes(1));
  await user.click(screen.getByRole("tab", { name: "随记" }));
  await screen.findByText(memo.body);
  await act(async () => resolve({ ...page, items: [bookmark("site", "old")], total: 1 }));
  expect(screen.queryByRole("link", { name: /test old/ })).toBeNull();
  const results = within(screen.getByRole("tabpanel"));
  await user.keyboard("{ArrowDown}");
  expect(results.getByText("test 2").closest(".global-search-row")).toHaveAttribute("data-active", "true");
  await user.keyboard("{ArrowUp}{Enter}");
  expect(push).toHaveBeenCalledWith("/memos?q=test%20%26");
});

it("locates sites in the complete listing and clears the search field", async () => {
  vi.mocked(readBookmarks).mockResolvedValue({ ...page, items: [bookmark("site", "1")], total: 1 });
  const { user } = setup("memos");
  await user.type(screen.getByRole("searchbox"), "test");
  await user.click(screen.getByRole("tab", { name: "网站" }));
  await user.click(await screen.findByRole("button", { name: "在网站列表查看全部结果" }));
  expect(push).toHaveBeenCalledWith("/sites?q=test&all=1");
  await user.click(screen.getByLabelText("清空搜索"));
  expect(screen.getByRole("searchbox")).toHaveValue("");
  expect(screen.queryByRole("link")).toBeNull();
});

it("reports an expired session without displaying results", async () => {
  const failure = { ok: false as const, code: "UNAUTHENTICATED" as const, message: "请重新登录" };
  vi.mocked(readMemos).mockResolvedValue(failure);
  const { user } = setup("memos");
  await user.type(screen.getByRole("searchbox"), "test");
  await waitFor(() => expect(notifyFailure).toHaveBeenCalledWith(failure));
  expect(screen.getByRole("status")).toHaveTextContent("请重新登录");
});

it("uses the latest write, respects overflow and drops search data on invalidation", () => {
  const seed = { userId, initialFetchedAt: Date.now() };
  const note = { ...memo, body: "已更新" };
  const site = bookmark("site", "1");
  const { result, rerender } = renderHook((initialFetchedAt: number) => {
    const initial = initialFetchedAt === seed.initialFetchedAt;
    const collection = useCollectionDataset({ userId, initialFetchedAt, initialDataset: initial ? [site] : undefined }, "site");
    const memos = useMemoDataset({ userId, initialFetchedAt, initialDataset: initial ? [memo] : undefined });
    return { collection, memos };
  }, { initialProps: seed.initialFetchedAt });
  act(() => {
    result.current.memos.patch(() => [note]);
    result.current.collection.patch(() => []);
  });
  expect(getCachedMemoDataset(userId)).toEqual([note]);
  expect(getCachedCollectionDataset(userId, "site")).toEqual([]);
  expect(getCachedCollectionDataset(userId, "skill")).toBeUndefined();
  expect(getCachedCollectionDataset("other", "site")).toBeUndefined();
  rerender(Date.now() + 100);
  expect(getCachedMemoDataset(userId)).toBeUndefined();
  expect(getCachedCollectionDataset(userId, "site")).toBeUndefined();
  rerender(seed.initialFetchedAt);
  clearMemoCache();
  clearCollectionCache();
  expect(getCachedMemoDataset(userId)).toBeUndefined();
  expect(getCachedCollectionDataset(userId, "site")).toBeUndefined();
});

it("debounces typing for 220ms and applies the memo list without navigating away", async () => {
  vi.useFakeTimers();
  try {
    vi.mocked(readMemos).mockResolvedValue({ ok: true, items: [memo], total: 1 });
    const { onSearch, onClose } = setup("memos");
    const input = screen.getByRole("searchbox");
    fireEvent.change(input, { target: { value: "t" } });
    await act(() => vi.advanceTimersByTimeAsync(120));
    fireEvent.change(input, { target: { value: "test" } });
    await act(() => vi.advanceTimersByTimeAsync(219));
    expect(readMemos).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(readMemos).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: memo.body }));
    expect(onSearch).toHaveBeenCalledWith("test");
    expect(onClose).toHaveBeenCalledOnce();
    expect(push).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});

it("shows prompt text and tags without linking to the internal URI", async () => {
  const prompt = { ...bookmark("prompt", "writing"), note: "写一篇文章", tags: ["写作", "中文"], url: "prompt://private" };
  vi.mocked(readBookmarks).mockResolvedValue({ ...page, items: [prompt], total: 1 });
  const { user } = setup("skill");
  await user.click(screen.getByRole("tab", { name: "Prompts" }));
  await user.type(screen.getByRole("searchbox"), "test &");
  expect(await screen.findByText("写一篇文章 · 写作 · 中文")).toBeVisible();
  expect(screen.getByRole("dialog").innerHTML).not.toContain("prompt://");
  await user.click(screen.getByRole("button", { name: /test writing/ }));
  expect(startNavigationProgress).toHaveBeenCalledBefore(push);
  expect(push).toHaveBeenCalledWith("/ai/prompts?q=test%20%26");
});

it("applies prompt searches locally on the prompt page", async () => {
  vi.mocked(readBookmarks).mockResolvedValue({ ...page, items: [bookmark("prompt", "1")], total: 1 });
  const { user, onSearch } = setup("prompt");
  expect(screen.getByRole("tab", { name: "Prompts" })).toHaveAttribute("aria-selected", "true");
  await user.type(screen.getByRole("searchbox"), "test");
  await user.click(await screen.findByRole("button", { name: "在Prompts列表查看全部结果" }));
  expect(onSearch).toHaveBeenCalledWith("test");
  expect(startNavigationProgress).not.toHaveBeenCalled();
  expect(push).not.toHaveBeenCalled();
});

it("prefers memo title over body in global search results", async () => {
  const titled: Memo = { ...memo, title: "季度复盘摘要", body: "详细复盘正文内容", tags: ["复盘"] };
  vi.mocked(readMemos).mockResolvedValue({ ok: true, items: [titled], total: 1 });
  const { user } = setup("memos");
  await user.type(screen.getByRole("searchbox"), "复盘");
  const row = await screen.findByRole("button", { name: /季度复盘摘要/ });
  expect(row).toHaveTextContent("详细复盘正文内容 · 复盘");
  expect(row.querySelector("mark")).toHaveTextContent("复盘");
});

it("renders cached search results without waiting for the network debounce", async () => {
  vi.useFakeTimers();
  try {
    renderHook(() => useCollectionDataset({
      userId, initialDataset: [bookmark("site", "instant")], initialFetchedAt: Date.now(),
    }, "site"));
    setup("site");
    await act(async () => {
      fireEvent.change(screen.getByRole("searchbox"), { target: { value: "instant" } });
    });
    expect(screen.getByRole("link", { name: /test instant/ })).toBeVisible();
    expect(readBookmarks).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});

it("shows cached groups while other scopes are offline or still loading", async () => {
  renderHook(() => useCollectionDataset({
    userId, initialDataset: [bookmark("site", "visible")], initialFetchedAt: Date.now(),
  }, "site"));
  const pending = Promise.withResolvers<Awaited<ReturnType<typeof readMemos>>>();
  vi.mocked(readMemos).mockReturnValue(pending.promise);
  const { user } = setup("site");
  await user.type(screen.getByRole("searchbox"), "visible");
  await user.click(screen.getByRole("tab", { name: "全部" }));
  expect(screen.getByRole("link", { name: /test visible/ })).toBeVisible();
  await act(async () => pending.resolve({ ok: false, message: "离线" }));
  expect(screen.getByRole("link", { name: /test visible/ })).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent("离线");
  expect(readBookmarks).not.toHaveBeenCalledWith(expect.objectContaining({ kind: "site" }));
});

it("keeps the highlighted local result when earlier groups finish loading", async () => {
  const items = [memo, { ...memo, id: "two", body: "test second" }];
  renderHook(() => useMemoDataset({ userId, initialDataset: items, initialFetchedAt: Date.now() }));
  const pending = Promise.withResolvers<Awaited<ReturnType<typeof readBookmarks>>>();
  vi.mocked(readBookmarks).mockReturnValueOnce(pending.promise);
  const { user, onSearch } = setup("memos");
  const input = screen.getByRole("searchbox");
  await user.type(input, "test");
  await user.click(screen.getByRole("tab", { name: "全部" }));
  await user.keyboard("{ArrowDown}");
  const selected = document.getElementById("search-item-1");
  expect(selected).toBeTruthy();
  await act(async () => pending.resolve({ ...page, items: [bookmark("site", "new")], total: 1 }));
  expect(screen.getByRole("link", { name: /test new/ })).toBeVisible();
  expect(input).toHaveAttribute("aria-activedescendant", "search-item-2");
  expect(document.getElementById("search-item-2")).toBe(selected);
  await user.keyboard("{Enter}");
  expect(onSearch).toHaveBeenCalledWith("test");
});

it("waits for the IME to commit before searching and cancels the prior debounce", async () => {
  vi.useFakeTimers();
  try {
    setup("site");
    const field = screen.getByRole("searchbox");
    fireEvent.change(field, { target: { value: "产品" } });
    fireEvent.compositionStart(field);
    fireEvent.change(field, { target: { value: "产品sheji" } });
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(readBookmarks).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: "产品设计" } });
    fireEvent.compositionEnd(field);
    await act(() => vi.advanceTimersByTimeAsync(220));
    expect(readBookmarks).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ q: "产品设计" }));
    fireEvent.compositionStart(field);
    fireEvent.compositionEnd(field);
    await act(() => vi.advanceTimersByTimeAsync(220));
    expect(readBookmarks).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});

it("uses the newly available site snapshot while typing and cancels the scheduled remote lookup", async () => {
  vi.useFakeTimers();
  try {
    const props = { userId, current: "site" as const, onSearch: vi.fn(), onClose: vi.fn() };
    const view = render(<GlobalSearchModal {...props} />);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "test" } });
    expect(screen.queryByRole("link", { name: /test match/ })).toBeNull();
    renderHook(() => useCollectionDataset({
      userId, initialDataset: [bookmark("site", "match")], initialFetchedAt: Date.now(),
    }, "site"));
    view.rerender(<GlobalSearchModal {...props} />);
    expect(screen.getByRole("link", { name: /test match/ })).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(readBookmarks).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});

it("shows English names, explanations and tags, then opens the flat term results", async () => {
  const term = { ...bookmark("term", "term"), meta: { en: "CLS" }, summary: "布局偏移", tags: ["抖动"] };
  vi.mocked(readBookmarks).mockResolvedValue({ ...page, items: [term], total: 1 });
  const { user } = setup("site");
  await user.type(screen.getByRole("searchbox"), "CLS");
  await user.click(screen.getByRole("tab", { name: "术语" }));
  await user.click(await screen.findByRole("button", { name: /CLS · 布局偏移 · 抖动/ }));
  expect(push).toHaveBeenCalledWith("/ai/terms?q=CLS&all=1");
});

it("suggests only current tags, keeps focus after filling and offers a broader search on no match", async () => {
  const user = userEvent.setup();
  const tags = [{ name: "图片", count: 2 }, { name: "打开慢", count: 5 }];
  render(<GlobalSearchModal userId={userId} current="term" onClose={vi.fn()} onSearch={vi.fn()} tags={tags} />);
  const field = screen.getByRole("searchbox");
  expect(field).toHaveAttribute("placeholder", "搜索术语、缩写或使用场景");
  expect(readBookmarks).not.toHaveBeenCalled();
  const suggestions = screen.getAllByRole("button", { name: /^搜索 / });
  expect(suggestions[0]).toHaveTextContent("打开慢");
  await user.click(suggestions[0]);
  expect(field).toHaveFocus();
  expect(field).toHaveValue("打开慢");
  await user.click(await screen.findByRole("button", { name: "在全部分类中搜索" }));
  expect(field).toHaveValue("打开慢");
  expect(field).toHaveFocus();
  expect(screen.getByRole("tab", { name: "全部" })).toHaveAttribute("aria-selected", "true");
  expect(await screen.findByText("没有匹配的结果")).toBeVisible();
  expect(screen.queryByRole("heading", { level: 3 })).toBeNull();
  await user.click(screen.getByLabelText("清空搜索"));
  expect(screen.queryByText("常用标签")).toBeNull();
});

it("supports keyboard navigation of scopes, hiding empty groups and sharing one list action per kind", async () => {
  vi.mocked(readBookmarks).mockImplementation(async ({ kind }) => kind === "site"
    ? { ...page, items: [bookmark("site", "one"), bookmark("site", "two")], total: 2 } : page);
  const { user } = setup("term");
  const tab = screen.getByRole("tab", { name: "术语" });
  tab.focus();
  await user.keyboard("{ArrowRight}");
  expect(screen.getByRole("tab", { name: "随记" })).toHaveFocus();
  await user.keyboard("{ArrowRight}");
  expect(screen.getByRole("tab", { name: "全部" })).toHaveFocus();
  await user.keyboard("{Enter}");
  const field = screen.getByRole("searchbox");
  expect(field).toHaveFocus();
  await user.keyboard("test");
  expect(await screen.findAllByRole("link")).toHaveLength(2);
  expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(1);
  expect(screen.getAllByRole("button", { name: /在.*列表查看全部结果/ })).toHaveLength(1);
  expect(screen.getByRole("status")).toHaveTextContent("找到 2 条结果");
});

it("brings late matches into view and treats pasted markup as plain text", async () => {
  const prompt = { ...bookmark("prompt", "writing"), note: "很长的段落".repeat(60) + "<script>例子</script>" };
  vi.mocked(readBookmarks).mockResolvedValue({ ...page, items: [prompt], total: 1 });
  const { user } = setup("prompt");
  await user.type(screen.getByRole("searchbox"), "<script>");
  const row = await screen.findByRole("button", { name: /test writing/ });
  expect(row.querySelector("mark")).toHaveTextContent("<script>");
  expect(row.querySelector("script")).toBeNull();
  expect(row.textContent!.length).toBeLessThan(100);
});
