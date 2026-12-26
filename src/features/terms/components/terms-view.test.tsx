import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { clearCollectionCache } from "@/features/collection/components/collection-cache";
import { readBookmarks, readCollectionDataset } from "@/features/collection/reads";
import { createPromptAction } from "@/features/prompts/actions";
import { deleteBookmarksAction } from "@/features/sites/actions";
import { copyText } from "@/lib/clipboard";
import type { Bookmark } from "@/server/db/bookmarks";
import { createTermAction, importTermsAction } from "../actions";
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
  await user.click(button("返回卡包墙"));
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

it("offers creation and import in an empty library", () => {
  setup("", []);
  expect(screen.getByText("还没有术语")).toBeVisible();
  expect(screen.getAllByRole("button", { name: "新建术语" })).toHaveLength(2);
  expect(button("批量导入术语")).toBeVisible();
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
  const field = await screen.findByLabelText("中文名称");
  fireEvent.keyDown(field, { key: "ArrowRight" });
  await user.keyboard("{Escape}");
  expect(active()).toHaveTextContent("预取");
});

it("keeps terms across packs and saves an editable composition into Prompts", async () => {
  const user = setup("?folder=web");
  await user.click(button("选用"));
  await user.click(button("卡包墙"));
  await user.click(button("打开卡包 未分类，1 条"));
  expect(screen.queryByRole("button", { name: "下一张" })).toBeNull();
  await user.click(button("选用"));
  expect(screen.getByText("已选 2")).toBeVisible();
  await user.click(button("组合生成 Prompt"));
  await user.selectOptions(await screen.findByLabelText("场景模板"), "perf");
  await user.type(screen.getByLabelText("补充当前项目/任务背景"), "图片站");
  vi.mocked(createPromptAction).mockResolvedValue({ ok: true, id: "p", bookmark: { ...first, kind: "prompt" } });
  await user.click(button("保存到 Prompts"));
  expect(createPromptAction).toHaveBeenCalledWith({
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
  await user.click(await screen.findByText("复制专业术语提炼 Prompt"));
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
  await user.click(button("确认导入"));
  expect(importTermsAction).toHaveBeenCalledWith({ entries: [expect.objectContaining({ externalId: "懒加载" })], conflictMode: "overwrite" });
  expect(readCollectionDataset).toHaveBeenCalledWith("owner", "term");
});

it("filters a flat pack, confirms deletion and removes the deleted selection", async () => {
  const user = setup("?folder=web");
  await user.click(button("平铺"));
  expect(location.search).toBe("?folder=web&view=list");
  await user.click(screen.getAllByRole("button", { name: "筛选标签 打开太慢" })[0]);
  expect(location.search).toContain("tag=");
  await user.click(button("清除标签筛选"));
  await user.click(screen.getAllByRole("button", { name: "选用" })[0]);
  await user.click(button("批量选择"));
  await user.click(screen.getByLabelText("选择 懒加载"));
  await user.click(button("删除"));
  expect(deleteBookmarksAction).not.toHaveBeenCalled();
  await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "删除" }));
  expect(deleteBookmarksAction).toHaveBeenCalledWith("term", ["a"]);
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
  await user.type(await screen.findByLabelText("中文名称"), "缓存");
  await user.type(screen.getByLabelText("通俗解释"), "解释");
  await user.type(screen.getByLabelText("可直接发给 AI 的指令"), "指令");
  await user.click(button("进阶信息"));
  await user.type(screen.getByLabelText("口语别名"), "慢、慢,等");
  await user.click(button("取消"));
  await user.click(button("继续编辑"));
  vi.mocked(createTermAction).mockResolvedValue({ ok: true, id: "d", bookmark: other });
  await user.click(button("保存"));
  expect(createTermAction).toHaveBeenCalledWith(expect.objectContaining({
    title: "缓存", summary: "解释", note: "指令", meta: expect.objectContaining({ aliases: ["慢", "等"] }),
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
  await user.click(button("选用"));
  vi.mocked(deleteBookmarksAction).mockResolvedValue({ ok: false, message: "删除失败" });
  await user.click(button("删除 懒加载"));
  await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "删除" }));
  expect(button("已选")).toBeVisible();
  expect(screen.getByText("已选 1")).toBeVisible();
  rerender(view("other"));
  expect(screen.queryByText("已选 1")).toBeNull();
});
