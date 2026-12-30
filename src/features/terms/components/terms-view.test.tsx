import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { clearCollectionCache } from "@/features/collection/components/collection-cache";
import { readBookmarks, readCollectionDataset } from "@/features/collection/reads";
import { createPromptAction } from "@/features/prompts/actions";
import { deleteBookmarksAction, moveBookmarksAction } from "@/features/sites/actions";
import { copyText } from "@/lib/clipboard";
import type { Bookmark } from "@/server/db/bookmarks";
import { createTermAction, importTermsAction, updateTermAction } from "../actions";
import { TERM_EXTRACTION_PROMPT } from "../import-parse";
import { TermsView } from "./terms-view";

vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  const subscribe = (listener: () => void) => {
    window.addEventListener("popstate", listener);
    return () => window.removeEventListener("popstate", listener);
  };
  return {
    usePathname: () => location.pathname,
    useSearchParams: () => new URLSearchParams(useSyncExternalStore(subscribe, () => location.search)),
    useRouter: () => ({ push: vi.fn() }),
  };
});
vi.mock("@/features/collection/reads", () => ({ readCollectionDataset: vi.fn(), readBookmarks: vi.fn() }));
vi.mock("@/features/collection/actions", () => ({ renameTagAction: vi.fn(), deleteTagAction: vi.fn() }));
vi.mock("@/features/prompts/actions", () => ({ createPromptAction: vi.fn() }));
vi.mock("@/features/sites/actions", () => ({ deleteBookmarksAction: vi.fn(), moveBookmarksAction: vi.fn(), createFolderAction: vi.fn() }));
vi.mock("@/lib/clipboard", () => ({ copyText: vi.fn() }));
vi.mock("../actions", () => ({ createTermAction: vi.fn(), updateTermAction: vi.fn(), importTermsAction: vi.fn() }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }) }));

const first: Bookmark = {
  id: "a", title: "懒加载", kind: "term", url: "term://a", externalId: "懒加载", folderId: "web",
  summary: "推迟加载屏外图片", note: "延后加载屏外图片，预留图片尺寸。", tags: ["打开太慢"],
  meta: { en: "Lazy Loading", caution: "避开首屏", related: ["缓存"] },
  createdAt: "2026-12-01", updatedAt: "2026-12-19", siteName: null, faviconUrl: null, coverUrl: null,
};
const second = { ...first, id: "b", title: "预加载", externalId: "预加载", folderId: "child", meta: { en: "Preload" }, updatedAt: "2026-12-18" };
const third = { ...first, id: "c", title: "预取", externalId: "预取", meta: { en: "Prefetch" }, updatedAt: "2026-12-17" };
const other = { ...first, id: "d", title: "缓存", externalId: "缓存", folderId: null, tags: ["重复请求"], meta: { en: "Cache" } };
const records = [first, second, third, other];
const folders = [
  { id: "web", name: "前端", parentId: null, position: 0, count: 3 },
  { id: "child", name: "性能", parentId: "web", position: 0, count: 1 },
  { id: "empty", name: "设计", parentId: null, position: 1, count: 0 },
];
const tags = [{ name: "打开太慢", count: 3 }, { name: "重复请求", count: 1 }];
const button = (name: string) => screen.getByRole("button", { name });
const active = () => within(screen.getByRole("region", { name: "翻牌台" })).getByRole("heading", { level: 2 });

beforeEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  clearCollectionCache();
  for (const method of ["pushState", "replaceState"] as const) {
    const original = history[method].bind(history);
    vi.spyOn(history, method).mockImplementation((...args) => {
      original(...args);
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
  }
  vi.mocked(copyText).mockResolvedValue(true);
  vi.mocked(deleteBookmarksAction).mockResolvedValue({ ok: true });
});

function setup(query = "", items: Bookmark[] = records, paged = false) {
  history.replaceState(null, "", "/ai/terms" + query);
  render(<TermsView userId="owner" email="test@example.org" settings={{ displayName: null, avatarUrl: null }}
    initialDataset={paged ? undefined : items} initialItems={[]} initialTotal={0} initialKey="seed" initialFetchedAt={Date.now()}
    initialUrlState={{ q: "", tag: null, folder: null, sort: "updated" }}
    tags={items.length ? tags : []} stats={{ total: items.length, thisWeek: 0 }} memosInbox={0}
    unfiledCount={items.filter(item => !item.folderId).length} folders={items.length ? folders : []} />);
  return userEvent.setup();
}

it("groups nested folders into packs, adds unfiled and opens empty domains", async () => {
  const user = setup();
  expect(screen.getByRole("list", { name: "术语卡包墙" })).toBeVisible();
  expect(button("打开卡包 前端，3 条")).toHaveTextContent("预加载");
  expect(button("打开卡包 未分类，1 条")).toBeVisible();
  await user.click(button("打开卡包 设计，0 条"));
  expect(screen.getByText("这个领域还没有术语")).toBeVisible();
  await user.click(button("卡包墙"));
  expect(location.search).toBe("");
});

it("uses the server subtree count when paged, even if the loaded page contains fewer terms", async () => {
  vi.mocked(readBookmarks).mockResolvedValue({ ok: true, items: [first], total: 2001, page: 1, pageSize: 15 });
  setup("", records, true);
  expect(await screen.findByRole("button", { name: "打开卡包 前端，3 条" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "打开卡包 前端，4 条" })).toBeNull();
});

it("recounts a local pack after deleting a nested term", async () => {
  const user = setup("?all=1");
  await user.click(button("删除 预加载"));
  await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "删除" }));
  await user.click(button("卡包墙"));
  expect(button("打开卡包 前端，2 条")).toBeVisible();
});

it("matches an English fallback when a stored term lacks a key and Chinese name", async () => {
  const user = setup("", [{ ...first, title: " ", externalId: null }]);
  await user.click(button("更多操作"));
  await user.click(await screen.findByText("批量导入术语"));
  fireEvent.change(await screen.findByLabelText("JSON 或 Markdown"), { target: { value: JSON.stringify([
    { title: "lazy loading", summary: "解释", prompt: "指令" },
  ]) } });
  await user.click(button("解析预览"));
  expect(screen.getByText("已存在")).toBeVisible();
});

it.each([{ items: [] }, { items: records }])("keeps one create, import and search entry in the Dock and top bar (%#)", async ({ items }) => {
  const user = setup("", items);
  if (!items.length) expect(screen.getByText("还没有术语")).toBeVisible();
  expect(button("新建术语").closest(".app-dock")).toBeTruthy();
  expect(button("全局搜索")).toBeVisible();
  expect(screen.queryByRole("searchbox")).toBeNull();
  expect(screen.queryByRole("button", { name: /批量导入/ })).toBeNull();
  await user.click(button("更多操作"));
  expect(await screen.findByRole("menuitem", { name: "批量导入术语" })).toBeVisible();
});

it("flips by neighbor, buttons, keyboard, touch and direct jump, skipping input and modal focus", async () => {
  const user = setup();
  await user.click(button("打开卡包 前端，3 条"));
  expect(active()).toHaveTextContent("懒加载");
  await user.click(screen.getByRole("button", { name: /下一张.*预加载/ }));
  expect(active()).toHaveTextContent("预加载");
  await user.click(screen.getByRole("button", { name: /上一张.*懒加载/ }));
  await user.click(button("上一张"));
  expect(active()).toHaveTextContent("预取");
  await user.keyboard("{ArrowRight}");
  expect(active()).toHaveTextContent("懒加载");
  await user.keyboard("{ArrowLeft}");
  expect(active()).toHaveTextContent("预取");
  await user.click(button("预加载"));
  expect(active()).toHaveTextContent("预加载");
  screen.getByLabelText("排序方式").focus();
  await user.keyboard("{ArrowRight}");
  expect(active()).toHaveTextContent("预加载");
  const card = screen.getByRole("article");
  fireEvent.touchStart(card, { touches: [{ clientX: 200, clientY: 50 }] });
  fireEvent.touchEnd(card, { changedTouches: [{ clientX: 100, clientY: 52 }] });
  expect(active()).toHaveTextContent("预取");
  await user.click(button("完整详情"));
  await screen.findByRole("dialog");
  await user.keyboard("{ArrowRight}{Escape}");
  expect(active()).toHaveTextContent("预取");
  await user.click(button("新建术语"));
  const field = await screen.findByLabelText("术语名称");
  fireEvent.keyDown(field, { key: "ArrowRight" });
  await user.keyboard("{Escape}");
  expect(active()).toHaveTextContent("预取");
});

it("keeps concept navigation and tags above the explanation and copies the whole instruction", async () => {
  const note = "先排查阻塞交互的脚本。\n".repeat(20) + "核对前后变化。";
  const user = setup("?folder=web", [{ ...first, note }, second]);
  const article = screen.getByRole("article");
  const jump = screen.getByRole("group", { name: "词条直达" });
  expect(jump.compareDocumentPosition(article) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(within(jump).getByRole("button", { name: "懒加载" })).toHaveAttribute("aria-current", "true");
  const tag = within(article).getByRole("button", { name: "筛选标签 打开太慢" });
  expect(tag.closest("header")).toContainElement(active());
  fireEvent.touchStart(tag, { touches: [{ clientX: 220, clientY: 50 }] });
  fireEvent.touchEnd(tag, { changedTouches: [{ clientX: 80, clientY: 50 }] });
  expect(active()).toHaveTextContent("懒加载");
  await user.click(button("复制指令"));
  expect(copyText).toHaveBeenCalledWith(note);
  const start = within(jump).getByRole("button", { name: "懒加载" });
  start.focus();
  await user.keyboard("{ArrowRight}");
  const next = within(jump).getByRole("button", { name: "预加载" });
  expect(next).toHaveAttribute("aria-current", "true");
  expect(next).toHaveFocus();
  expect(start).toHaveAttribute("tabindex", "-1");
  await user.tab();
  expect(button("下一张")).toHaveFocus();
  await user.click(button("筛选标签 打开太慢"));
  expect(button("清除标签筛选")).toBeVisible();
});

it("presents the explanation and instruction before reference fields, with one copy action in the reader", async () => {
  const meta = { ...first.meta, aliases: ["延迟加载"], whenToUse: "图片列表", caution: "避开首屏", example: "滚动时加载" };
  const user = setup("?folder=web", [{ ...first, meta }]);
  expect(screen.queryByRole("group", { name: "词条直达" })).toBeNull();
  await user.click(button("完整详情"));
  const reader = within(await screen.findByRole("dialog", { name: "懒加载" }));
  const body = reader.getByRole("region", { name: "术语详情" });
  expect(body.textContent).toContain(first.summary + "AI 指令" + first.note);
  expect(Array.from(body.querySelectorAll("dt"), el => el.textContent))
    .toEqual(["适用场景", "注意事项", "实践案例", "口语别名", "相关术语"]);
  for (const value of [meta.whenToUse, meta.caution, meta.example, ...meta.aliases]) {
    expect(reader.getByText(value)).toBeVisible();
  }
  const copy = reader.getByRole("button", { name: /复制/ });
  await user.click(copy);
  expect(copyText).toHaveBeenCalledWith(first.note);
  await user.click(reader.getByRole("button", { name: "编辑 懒加载" }));
  expect(await screen.findByLabelText("术语名称")).toHaveValue("懒加载");
});

it("keeps terms across packs and saves an editable composition into Prompts", async () => {
  const user = setup("?folder=web");
  await user.click(button("加入组合"));
  await user.click(button("卡包墙"));
  await user.click(button("打开卡包 未分类，1 条"));
  expect(screen.queryByRole("button", { name: "下一张" })).toBeNull();
  await user.click(button("加入组合"));
  expect(screen.getByText("已选 2")).toBeVisible();
  await user.click(button("组合生成 Prompt"));
  await user.selectOptions(await screen.findByLabelText("场景模板"), "perf");
  await user.type(screen.getByLabelText("补充当前项目/任务背景"), "图片站");
  vi.mocked(createPromptAction).mockResolvedValue({ ok: true, id: "p", bookmark: { ...first, kind: "prompt" } });
  await user.click(button("保存到 Prompts"));
  expect(createPromptAction).toHaveBeenCalledWith("owner", {
    title: "性能优化专项 · 懒加载 · 缓存", folderId: null, tags: ["打开太慢", "重复请求"],
    body: expect.stringMatching(/图片站[\s\S]*懒加载[\s\S]*避开首屏[\s\S]*缓存[\s\S]*先建立基线/),
  });
  expect(toast.success).toHaveBeenCalledWith("已保存到 Prompts");
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("previews existing entries, changes conflict strategy, and refreshes after import", async () => {
  const user = setup();
  await user.click(button("更多操作"));
  await user.click(await screen.findByText("批量导入术语"));
  await user.click(await screen.findByRole("button", { name: "复制专业术语提炼 Prompt" }));
  expect(copyText).toHaveBeenCalledWith(TERM_EXTRACTION_PROMPT);
  fireEvent.change(screen.getByLabelText("JSON 或 Markdown"), { target: { value: JSON.stringify([
    { title: "懒加载", summary: "解释", prompt: "指令" }, { title: "布局偏移", summary: "解释", prompt: "指令" },
  ]) } });
  await user.click(button("解析预览"));
  expect(screen.getByText("已存在")).toBeVisible();
  expect(screen.getByText("新增")).toBeVisible();
  await user.click(screen.getByLabelText("覆盖更新"));
  await user.click(screen.getByLabelText("导入 布局偏移"));
  vi.mocked(importTermsAction).mockResolvedValue({ ok: true, created: 0, updated: 1, skipped: 0, foldersCreated: 0 });
  vi.mocked(readCollectionDataset).mockResolvedValue({
    ok: true, items: records, folders, tags, unfiledCount: 1, stats: { total: 4, thisWeek: 0 }, fetchedAt: Date.now() + 100,
  });
  await user.click(button("确认导入 1 条"));
  expect(importTermsAction).toHaveBeenCalledWith("owner", { entries: [expect.objectContaining({ externalId: "懒加载" })], conflictMode: "overwrite" });
  expect(readCollectionDataset).toHaveBeenCalledWith("owner", "term");
});

it("filters a flat pack, confirms deletion and removes the deleted selection", async () => {
  const user = setup("?folder=web");
  await user.click(button("管理术语"));
  expect(location.search).toBe("?folder=web&view=list");
  await user.click(screen.getAllByRole("button", { name: "筛选标签 打开太慢" })[0]);
  expect(location.search).toContain("tag=");
  await user.click(button("清除标签筛选"));
  await user.click(screen.getAllByRole("button", { name: "加入组合" })[0]);
  await user.click(button("批量选择"));
  await user.click(screen.getByLabelText("选择 懒加载"));
  await user.click(button("删除"));
  expect(deleteBookmarksAction).not.toHaveBeenCalled();
  await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "删除" }));
  expect(deleteBookmarksAction).toHaveBeenCalledWith("owner", "term", ["a"]);
  expect(screen.queryByRole("complementary", { name: "已选术语" })).toBeNull();
  expect(screen.queryByLabelText("查看术语：懒加载")).toBeNull();
});

it("follows a related term to the global flat list and creates with advanced fields", async () => {
  const user = setup("?folder=web");
  await user.click(button("完整详情"));
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "缓存" }));
  expect(location.search).toContain("all=1");
  expect(location.search).not.toContain("folder=");
  expect(button("查看术语：缓存")).toBeVisible();
  await user.click(button("新建术语"));
  await user.type(await screen.findByLabelText("术语名称"), "缓存策略");
  await user.type(screen.getByLabelText("通俗解释"), "解释");
  await user.type(screen.getByLabelText("可直接发给 AI 的指令"), "指令");
  await user.click(button("进阶信息"));
  await user.type(screen.getByLabelText("口语别名"), "慢、慢,等");
  await user.click(button("取消"));
  await user.click(button("继续编辑"));
  vi.mocked(createTermAction).mockResolvedValue({ ok: true, id: "e", bookmark: { ...other, id: "e", title: "缓存策略", externalId: "缓存策略" } });
  await user.click(button("保存"));
  expect(createTermAction).toHaveBeenCalledWith("owner", expect.objectContaining({
    title: "缓存策略", summary: "解释", note: "指令", meta: expect.objectContaining({ aliases: ["慢", "等"] }),
  }));
});

it("loads the next page near the end of a remote pack", async () => {
  const items = Array.from({ length: 16 }, (_, index) => ({ ...first, id: String(index), title: `词条${index}` }));
  vi.mocked(readBookmarks).mockImplementation(async ({ page }) => ({
    ok: true, page, pageSize: 15, total: 16, items: page === 1 ? items.slice(0, 15) : items.slice(15),
  }));
  const user = setup("?folder=web", items, true);
  await user.click(await screen.findByRole("button", { name: "词条13" }));
  await waitFor(() => expect(button("词条15")).toBeVisible());
  expect(readBookmarks).toHaveBeenCalledWith(expect.objectContaining({
    kind: "term", page: 2, expectedUserId: "owner", folderIds: ["web", "child"],
  }));
});

it("uses the full local pack beyond the first 15 and resets the folder when searching", async () => {
  const items = Array.from({ length: 20 }, (_, index) => ({ ...first, id: String(index), title: `词条${index}` }));
  const user = setup("?folder=web", items);
  expect(within(screen.getByRole("group", { name: "词条直达" })).getAllByRole("button")).toHaveLength(20);
  await user.click(button("词条19"));
  expect(active()).toHaveTextContent("词条19");
  await user.click(button("全局搜索"));
  await user.type(await screen.findByRole("searchbox"), "词条18{Enter}");
  expect(location.search).toContain("all=1");
  expect(location.search).not.toContain("folder=");
  expect(button("查看术语：词条18")).toBeVisible();
  expect(readBookmarks).not.toHaveBeenCalled();
});

it("keeps the selected term after a failed deletion and clears it on account switch", async () => {
  const user = userEvent.setup();
  history.replaceState(null, "", "/ai/terms?folder=web");
  const view = (userId: string) => <TermsView userId={userId} email="test@example.org"
    settings={{ displayName: null, avatarUrl: null }} initialDataset={records} initialItems={[]}
    initialTotal={0} initialKey="seed" initialFetchedAt={Date.now()}
    initialUrlState={{ q: "", tag: null, folder: "web", sort: "updated" }}
    tags={tags} stats={{ total: records.length, thisWeek: 0 }} memosInbox={0} unfiledCount={1} folders={folders} />;
  const { rerender } = render(view("owner"));
  await user.click(button("加入组合"));
  vi.mocked(deleteBookmarksAction).mockResolvedValue({ ok: false, message: "删除失败" });
  await user.click(button("完整详情"));
  await user.click(await screen.findByRole("button", { name: "删除 懒加载" }));
  await user.click(button("删除"));
  expect(deleteBookmarksAction).toHaveBeenCalledWith("owner", "term", ["a"]);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(button("已加入")).toBeVisible();
  expect(screen.getByText("已选 1")).toBeVisible();
  rerender(view("other"));
  expect(screen.queryByText("已选 1")).toBeNull();
});

it("flags name collisions before saving and continues with a clean form in the same domain", async () => {
  const user = setup("?folder=child");
  await user.click(button("新建术语"));
  const name = await screen.findByLabelText("术语名称");
  await user.type(name, " 懒加载 ");
  expect(name).toHaveAttribute("aria-invalid", "true");
  expect(button("保存")).toBeDisabled();
  await user.clear(name);
  await user.type(name, "资源优先级");
  await user.type(screen.getByLabelText("通俗解释"), "先加载关键资源");
  await user.click(button("填入指令模板"));
  const note = screen.getByLabelText("可直接发给 AI 的指令");
  expect(note).toHaveFocus();
  expect((note as HTMLTextAreaElement).value).toContain("资源优先级");
  await user.type(note, "先看首页。");
  await user.type(screen.getByLabelText("场景标签"), "慢");
  const bookmark = { ...second, id: "new", title: "资源优先级", externalId: "资源优先级" };
  vi.mocked(createTermAction).mockResolvedValueOnce({ ok: false, message: "保存失败" })
    .mockResolvedValueOnce({ ok: true, id: bookmark.id, bookmark });
  await user.click(button("保存并继续"));
  expect(name).toHaveValue("资源优先级");
  await user.click(button("保存并继续"));
  expect(createTermAction).toHaveBeenLastCalledWith("owner", expect.objectContaining({
    folderId: "child", note: expect.stringContaining("先看首页。"), tags: ["慢"],
  }));
  expect(screen.getByLabelText("术语名称")).toHaveFocus();
  expect(screen.getByLabelText("术语名称")).toHaveValue("");
  expect(screen.getByLabelText("场景标签")).toHaveValue("");
  expect(screen.getByLabelText("可直接发给 AI 的指令")).toHaveValue("");
  expect(button("选择所属领域")).toHaveTextContent("前端 / 性能");
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("opens the management list directly, edits without losing hidden fields and moves selected terms", async () => {
  const user = setup();
  await user.click(button("管理术语"));
  expect(location.search).toBe("?all=1");
  await user.selectOptions(screen.getByLabelText("按领域筛选"), "web");
  expect(location.search).toBe("?folder=web&view=list");
  await user.click(button("编辑 懒加载"));
  await screen.findByLabelText("术语名称");
  expect(button("保存")).toBeEnabled();
  expect(button("进阶信息")).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByText("保存并继续")).toBeNull();
  vi.mocked(updateTermAction).mockResolvedValue({ ok: true, bookmark: first });
  await user.click(button("保存"));
  expect(updateTermAction).toHaveBeenCalledWith("owner", "a", expect.objectContaining({
    meta: expect.objectContaining({ caution: "避开首屏", related: ["缓存"] }),
  }));
  await user.click(button("批量选择"));
  await user.click(screen.getByText("懒加载"));
  await user.click(screen.getByLabelText("选择 预取"));
  expect(screen.queryByRole("button", { name: "编辑 懒加载" })).toBeNull();
  vi.mocked(moveBookmarksAction).mockResolvedValue({ ok: true, moved: 2 });
  await user.click(button("移动到文件夹"));
  await user.click(within(await screen.findByRole("dialog")).getByText("设计"));
  expect(moveBookmarksAction).toHaveBeenCalledWith("owner", "term", ["a", "c"], "empty");
  expect(screen.queryByText("懒加载")).toBeNull();
  expect(screen.getByText("预加载")).toBeVisible();
  await user.click(screen.getByLabelText("选择 预加载"));
  await user.click(button("移动到文件夹"));
  await user.click(within(await screen.findByRole("dialog")).getByText("设计"));
  expect(screen.getByText("这个领域还没有术语")).toBeVisible();
  await user.click(button("取消选择"));
  expect(button("批量选择")).toBeDisabled();
});

it("keeps search usable during paged reads and ignores stale results", async () => {
  const slow = Promise.withResolvers<Awaited<ReturnType<typeof readBookmarks>>>();
  vi.mocked(readBookmarks).mockImplementation(async ({ q }) => {
    if (q === "slow") return slow.promise;
    return { ok: true, items: [q === "Cache" ? other : first], total: 1, page: 1, pageSize: 15 };
  });
  const user = setup("?all=1", records, true);
  await screen.findByLabelText("查看术语：懒加载");
  await user.click(button("全局搜索"));
  await user.type(await screen.findByRole("searchbox"), "slow{Enter}");
  expect(screen.getByText("正在查找术语…")).toBeVisible();
  expect(screen.queryByLabelText("编辑 懒加载")).toBeNull();
  await user.click(button("全局搜索"));
  const field = await screen.findByRole("searchbox");
  expect(field).toHaveValue("slow");
  await user.clear(field);
  await user.type(field, "Cache{Enter}");
  expect(await screen.findByLabelText("查看术语：缓存")).toBeVisible();
  await act(async () => slow.resolve({ ok: true, items: [first], total: 1, page: 1, pageSize: 15 }));
  expect(button("查看术语：缓存")).toBeVisible();
  expect(screen.queryByLabelText("查看术语：懒加载")).toBeNull();
});

it("uses global search for aliases, restores the query and clears it without losing the domain", async () => {
  const user = setup("", [{ ...first, meta: { aliases: ["白屏久"] } }, other]);
  await user.keyboard("/");
  const field = await screen.findByRole("searchbox");
  fireEvent.compositionStart(field);
  fireEvent.change(field, { target: { value: "bai" } });
  fireEvent.keyDown(field, { key: "Enter" });
  expect(location.search).toBe("");
  fireEvent.change(field, { target: { value: "白屏久" } });
  fireEvent.compositionEnd(field);
  expect(screen.getByRole("button", { name: /别名 · 白屏久/ })).toBeVisible();
  await user.keyboard("{Enter}");
  expect(screen.getByText("别名 · 白屏久")).toBeVisible();
  expect(new URLSearchParams(location.search).get("q")).toBe("白屏久");
  expect(screen.queryByRole("searchbox")).toBeNull();
  history.back();
  await waitFor(() => expect(button("管理术语")).toBeVisible());
  history.forward();
  await waitFor(() => expect(button("清除搜索筛选")).toHaveTextContent("白屏久"));
  await user.click(button("全局搜索"));
  expect(await screen.findByRole("searchbox")).toHaveValue("白屏久");
  await user.keyboard("{Escape}");
  await user.selectOptions(screen.getByLabelText("按领域筛选"), "web");
  await user.click(button("清除搜索筛选"));
  expect(location.search).toBe("?folder=web&view=list");
  expect(screen.queryByLabelText("清除搜索筛选")).toBeNull();
  expect(readBookmarks).not.toHaveBeenCalled();
});

it("recalculates writes after deselection and compares overwrites before importing to a nested domain", async () => {
  const user = setup();
  await user.click(button("更多操作"));
  await user.click(await screen.findByRole("menuitem", { name: "批量导入术语" }));
  const raw = JSON.stringify([
    { title: "懒加载", summary: "新的解释", prompt: "指令一" },
    { title: "懒加载", summary: "第二种解释", prompt: "指令二" },
    { title: "新术语", summary: "解释", prompt: "指令" },
    { title: "不完整" },
  ]);
  fireEvent.change(await screen.findByLabelText("JSON 或 Markdown"), { target: { value: raw } });
  await user.click(button("解析预览"));
  expect(screen.getByRole("alert")).toHaveTextContent("第 4 条");
  expect(screen.getByText("新增 1 · 更新 0 · 跳过 2")).toBeVisible();
  await user.click(screen.getByLabelText("导入 新术语"));
  expect(button("无可导入项")).toBeDisabled();
  expect(screen.getByLabelText(/全选/)).toBePartiallyChecked();
  expect(importTermsAction).not.toHaveBeenCalled();
  await user.click(screen.getAllByLabelText("导入 懒加载")[0]);
  await user.click(screen.getByLabelText("覆盖更新"));
  expect(screen.getByText("新增 0 · 更新 1 · 跳过 0")).toBeVisible();
  await user.click(screen.getByText("更新"));
  expect(screen.getAllByText(first.note!).some(el => el.closest("details")?.open)).toBe(true);
  await user.selectOptions(screen.getByLabelText("导入领域"), "child");
  vi.mocked(importTermsAction).mockResolvedValueOnce({ ok: false, message: "导入失败" });
  await user.click(button("确认导入 1 条"));
  expect(importTermsAction).toHaveBeenCalledWith("owner", {
    conflictMode: "overwrite", entries: [expect.objectContaining({ note: "指令二", folderPath: ["前端", "性能"] })],
  });
  await user.click(button("重新编辑"));
  expect(screen.getByLabelText("JSON 或 Markdown")).toHaveValue(raw);
  await user.keyboard("{Escape}");
  await user.click(button("继续导入"));
  expect(screen.getByLabelText("JSON 或 Markdown")).toHaveValue(raw);
  await user.click(button("解析预览"));
  expect(screen.getByLabelText("跳过已存在")).toBeChecked();
});

it("previews a dropped file immediately and asks before replacing pasted text", async () => {
  const user = setup();
  await user.click(button("更多操作"));
  await user.click(await screen.findByRole("menuitem", { name: "批量导入术语" }));
  const file = new File([], "terms.json");
  const read = vi.fn().mockResolvedValue(JSON.stringify({ title: "新术语", summary: "解释", prompt: "执行" }));
  Object.defineProperty(file, "text", { value: read });
  const drop = await screen.findByRole("button", { name: /选择文件/ });
  fireEvent.drop(drop, { dataTransfer: { files: [file] } });
  expect(await screen.findByText("确认导入 1 条")).toBeEnabled();
  expect(importTermsAction).not.toHaveBeenCalled();
  await user.click(button("重新编辑"));
  fireEvent.change(screen.getByLabelText("JSON 或 Markdown"), { target: { value: "保留输入" } });
  fireEvent.change(screen.getByLabelText("选择术语文件"), { target: { files: [file] } });
  expect(read).toHaveBeenCalledTimes(1);
  await user.keyboard("{Escape}");
  expect(screen.getByLabelText("JSON 或 Markdown")).toHaveValue("保留输入");
});
