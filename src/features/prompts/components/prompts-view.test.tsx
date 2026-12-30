import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { readCollectionDataset } from "@/features/collection/reads";
import { clearCollectionCache } from "@/features/collection/components/collection-cache";
import { createFolderAction, deleteBookmarksAction, moveBookmarksAction } from "@/features/sites/actions";
import { generateTitleAction } from "@/features/settings/actions";
import { notifyFailure } from "@/lib/action-feedback";
import { copyText } from "@/lib/clipboard";
import type { Bookmark } from "@/server/db/bookmarks";
import { createPromptAction, updatePromptAction } from "../actions";
import { PromptsView } from "./prompts-view";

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
vi.mock("@/features/collection/reads", () => ({ readCollectionDataset: vi.fn() }));
vi.mock("@/lib/cache-sync", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/cache-sync")>(),
  subscribeChanges(owner: string, kind: string, refresh: () => void) {
    const key = owner + ":" + kind;
    window.addEventListener(key, refresh);
    return () => window.removeEventListener(key, refresh);
  },
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn() }) }));
vi.mock("@/lib/action-feedback", () => ({ notifyFailure: vi.fn() }));
vi.mock("@/lib/clipboard", () => ({ copyText: vi.fn() }));
vi.mock("@/features/settings/actions", () => ({ generateTitleAction: vi.fn() }));
vi.mock("../actions", () => ({ createPromptAction: vi.fn(), updatePromptAction: vi.fn() }));
vi.mock("@/features/sites/actions", () => ({ createFolderAction: vi.fn(), deleteBookmarksAction: vi.fn(), moveBookmarksAction: vi.fn() }));
vi.mock("@/features/collection/actions", () => ({ renameTagAction: vi.fn(), deleteTagAction: vi.fn() }));

const prompt: Bookmark = {
  id: "one", title: "文章提纲", kind: "prompt", url: "prompt://private", folderId: "work",
  note: "# 要点\n\n- 内容\n\n~~~js\nconst x = 1;\n~~~\n\n[文档](https://example.org/) [风险](javascript:alert(1))",
  tags: ["写作"], createdAt: "2026-12-01", updatedAt: "2026-12-14", meta: {},
  siteName: null, faviconUrl: null, coverUrl: null, externalId: null, summary: null,
};
const other = { ...prompt, id: "two", title: "摘要", note: "简洁", tags: [], folderId: null, updatedAt: "2026-12-10" };
const button = (name: string) => screen.getByRole("button", { name });
const open = () => button("查看 Prompt：文章提纲");
const dialog = () => within(screen.getByRole("dialog"));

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

function setup(items = [prompt, other], query = "") {
  history.replaceState(null, "", "/ai/prompts" + query);
  render(<PromptsView userId="owner" email="test@example.org" settings={{ displayName: null, avatarUrl: null }}
    initialDataset={items} initialItems={[]} initialTotal={0} initialKey="seed" initialFetchedAt={Date.now()}
    initialUrlState={{ q: "", tag: null, folder: null, sort: "updated" }}
    tags={[{ name: "写作", count: 1 }]} stats={{ total: items.length, thisWeek: 0 }} memosInbox={0} unfiledCount={1}
    folders={[{ id: "work", name: "工作", parentId: null, position: 0, count: 1 }]} />);
  return userEvent.setup();
}

it("opens the selected folder prompt and restores the previous filter after closing", async () => {
  const user = setup([prompt, other], "?q=摘要");
  await user.click(button("文件夹"));
  screen.getByRole("menuitem", { name: /^工作/ }).focus();
  await user.keyboard("{ArrowRight}");
  const entry = await screen.findByRole("menuitem", { name: /文章提纲/ });
  expect(entry).not.toHaveAttribute("href");
  await user.click(entry);
  expect(await screen.findByRole("region", { name: "提示词正文" })).toHaveTextContent("要点");
  await user.click(dialog().getByRole("button", { name: "关闭" }));
  expect(new URLSearchParams(location.search).get("q")).toBe("摘要");
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("renders a plain preview with folder and tags but no internal URI", () => {
  setup();
  expect(open()).toHaveTextContent("# 要点");
  expect(screen.getByText("工作")).toBeVisible();
  expect(button("筛选标签 写作")).toBeVisible();
  expect(document.body.innerHTML).not.toContain("prompt://");
  expect(document.querySelector(".prompt-open a, .prompt-open button")).toBeNull();
});

it("creates from the empty list with only the four fields and updates the cache", async () => {
  const user = setup([]);
  expect(screen.getByText("还没有收藏提示词")).toBeVisible();
  await user.click(button("新建 Prompt"));
  await screen.findByRole("dialog");
  expect(dialog().getAllByRole("textbox").map(field => field.getAttribute("maxlength"))).toEqual(["120", "20000", "20"]);
  expect(dialog().getAllByRole("button", { name: "选择文件夹" })).toHaveLength(1);
  expect(screen.queryByText(/模型|备注/)).toBeNull();
  await user.click(button("保存"));
  expect(screen.getByRole("alert")).toBeVisible();
  expect(createPromptAction).not.toHaveBeenCalled();
  await user.type(screen.getByLabelText("标题"), "文章提纲");
  await user.type(screen.getByLabelText("提示词正文"), "写作正文");
  await user.click(button("选择文件夹"));
  await user.click(button("工作"));
  await user.type(dialog().getByLabelText("标签"), "草稿{Enter}");
  await user.click(button("移除标签 草稿"));
  await user.click(button("写作"));
  vi.mocked(createPromptAction).mockResolvedValue({ ok: true, id: prompt.id, bookmark: prompt });
  await user.click(button("保存"));
  expect(createPromptAction).toHaveBeenCalledWith("owner", { title: prompt.title, body: "写作正文", folderId: "work", tags: ["写作"] });
  expect(open()).toBeVisible();
  expect(toast).toHaveBeenCalledWith("已创建 Prompt");
});

it.each(["{Enter}", " "])("opens safe Markdown with %s and restores focus on Escape", async key => {
  const user = setup();
  open().focus();
  await user.keyboard(key);
  const body = within(await screen.findByRole("region", { name: "提示词正文" }));
  const tag = body.getByRole("button", { name: "筛选标签 写作" });
  const heading = body.getByRole("heading", { name: "要点" });
  expect(heading).toBeVisible();
  expect(tag.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(body.getByRole("listitem")).toHaveTextContent("内容");
  expect(body.getByText("const x = 1;").closest("pre")).not.toBeNull();
  expect(body.getByRole("link")).toHaveAttribute("href", "https://example.org/");
  expect(body.queryByRole("link", { name: "风险" })).toBeNull();
  await user.keyboard("{Escape}");
  expect(open()).toHaveFocus();
});

it("copies the original from both surfaces and reports clipboard errors", async () => {
  const user = setup();
  await user.click(button("复制 文章提纲"));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(copyText).toHaveBeenCalledWith(prompt.note);
  expect(toast).toHaveBeenCalledWith("已复制提示词");
  await user.click(open());
  await screen.findByRole("dialog");
  await user.click(button("复制原文"));
  expect(copyText).toHaveBeenCalledTimes(2);
  expect(copyText).toHaveBeenLastCalledWith(prompt.note);
  vi.mocked(copyText).mockResolvedValueOnce(false);
  await user.click(button("复制原文"));
  expect(notifyFailure).toHaveBeenCalledWith({ message: "复制失败，请手动打开复制" });
});

it("filters from reader tags and clears the chip", async () => {
  const user = setup();
  await user.click(open());
  await screen.findByRole("dialog");
  await user.click(dialog().getByRole("button", { name: "筛选标签 写作" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByText("摘要")).toBeNull();
  await user.click(button("清除标签筛选"));
  expect(screen.getByText("摘要")).toBeVisible();
});

it("keeps a failed edit, blocks Escape and duplicate saves while pending, then updates the list", async () => {
  const user = setup();
  await user.click(open());
  await user.click(await screen.findByRole("button", { name: "编辑" }));
  const title = await screen.findByLabelText("标题");
  await user.type(title, "新版");
  let finish!: (result: Awaited<ReturnType<typeof updatePromptAction>>) => void;
  vi.mocked(updatePromptAction).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  await user.click(button("保存"));
  await user.keyboard("{Escape}");
  expect(title).toBeDisabled();
  fireEvent.submit(title.closest("form")!);
  expect(updatePromptAction).toHaveBeenCalledTimes(1);
  finish({ ok: false, message: "保存失败" });
  await waitFor(() => expect(notifyFailure).toHaveBeenCalledWith({ ok: false, message: "保存失败" }));
  expect(title).toHaveValue("文章提纲新版");
  const updated = { ...prompt, title: "文章提纲新版" };
  vi.mocked(updatePromptAction).mockResolvedValueOnce({ ok: true, bookmark: updated });
  await user.click(button("保存"));
  expect(updatePromptAction).toHaveBeenCalledWith("owner", "one", {
    title: updated.title, body: prompt.note, tags: prompt.tags, folderId: "work",
    original: { title: prompt.title, note: prompt.note, tags: prompt.tags, folderId: "work" },
  });
  expect(button("查看 Prompt：文章提纲新版")).toBeVisible();
});

it("requires confirmation for deletion from the reader", async () => {
  const user = setup();
  await user.click(open());
  await user.click(await screen.findByRole("button", { name: "删除" }));
  const confirm = within(screen.getByRole("dialog", { name: "删除 Prompt" }));
  expect(deleteBookmarksAction).not.toHaveBeenCalled();
  await user.click(confirm.getByRole("button", { name: "删除" }));
  expect(deleteBookmarksAction).toHaveBeenCalledWith("owner", "prompt", ["one"]);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByText("文章提纲")).toBeNull();
});

it("moves selected prompts and confirms batch deletion", async () => {
  const user = setup();
  vi.mocked(moveBookmarksAction).mockResolvedValueOnce({ ok: true, moved: 2 });
  await user.click(button("批量选择"));
  await user.click(screen.getByLabelText("全选本页"));
  await user.click(button("移动到文件夹"));
  await user.click(button("工作"));
  expect(moveBookmarksAction).toHaveBeenCalledWith("owner", "prompt", ["one", "two"], "work");
  await user.click(screen.getByLabelText("全选本页"));
  await user.click(button("删除"));
  expect(deleteBookmarksAction).not.toHaveBeenCalled();
  await user.click(dialog().getByRole("button", { name: "删除" }));
  expect(deleteBookmarksAction).toHaveBeenCalledWith("owner", "prompt", ["two", "one"]);
  expect(screen.getByText("还没有收藏提示词")).toBeVisible();
});

it("clears search, changes sort and filters by folder", async () => {
  const user = setup([prompt, other], "?q=简洁");
  expect(screen.queryByText("文章提纲")).toBeNull();
  await user.click(button("清除搜索筛选"));
  expect(open()).toBeVisible();
  await user.selectOptions(screen.getByLabelText("排序方式"), "oldest");
  expect(location.search).toBe("?sort=oldest");
  await user.click(button("文件夹"));
  await user.click(screen.getByRole("menuitem", { name: /^工作/ }));
  expect(screen.queryByText("摘要")).toBeNull();
  expect(open()).toBeVisible();
});

it("follows remote edits and closes the reader when the prompt disappears", async () => {
  const user = setup();
  await user.click(open());
  await screen.findByRole("dialog");
  const snapshot = {
    ok: true as const, folders: [], unfiledCount: 0, tags: [], stats: { total: 1, thisWeek: 0 },
    fetchedAt: Date.now() + 100,
  };
  vi.mocked(readCollectionDataset).mockResolvedValueOnce({ ...snapshot, items: [{ ...prompt, note: "另一页的修改" }] });
  fireEvent(window, new Event("owner:prompt"));
  expect(await dialog().findByText("另一页的修改")).toBeVisible();
  expect(readCollectionDataset).toHaveBeenCalledWith("owner", "prompt");
  vi.mocked(readCollectionDataset).mockResolvedValueOnce({ ...snapshot, items: [], stats: { total: 0, thisWeek: 0 } });
  fireEvent(window, new Event("owner:prompt"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByText("还没有收藏提示词")).toBeVisible();
});

it("keeps the Prompt draft through nested Escape and selects a new subfolder before refresh", async () => {
  const user = setup();
  await user.click(button("新建 Prompt"));
  await screen.findByRole("dialog");
  await user.type(screen.getByLabelText("标题"), "草稿");
  await user.type(screen.getByLabelText("提示词正文"), "测试正文");
  const create = button("新建");
  await user.click(create);
  expect(screen.getByLabelText("文件夹名称")).toHaveFocus();
  await user.keyboard("{Escape}");
  expect(screen.queryByLabelText("文件夹名称")).toBeNull();
  await waitFor(() => expect(create).toHaveFocus());
  expect(screen.getByLabelText("标题")).toHaveValue("草稿");

  await user.click(create);
  await user.click(button("选择新建文件夹的上级"));
  await user.click(button("工作"));
  vi.mocked(createFolderAction).mockResolvedValueOnce({ ok: false, message: "同级重名" })
    .mockResolvedValueOnce({ ok: true, id: "new" });
  await user.type(screen.getByLabelText("文件夹名称"), "资料{Enter}");
  expect(await screen.findByText("同级重名")).toBeVisible();
  vi.mocked(readCollectionDataset).mockReturnValueOnce(new Promise(() => {}));
  await user.click(button("创建"));
  expect(createFolderAction).toHaveBeenCalledWith("owner", "prompt", "资料", "work");
  expect(readCollectionDataset).toHaveBeenCalledWith("owner", "prompt");
  expect(button("选择文件夹")).toHaveTextContent(/工作.*资料/);
  const bookmark = { ...prompt, title: "草稿", folderId: "new" };
  vi.mocked(readCollectionDataset).mockResolvedValueOnce({
    ok: true, items: [bookmark], folders: [{ id: "new", name: "资料", parentId: "work", position: 0, count: 1 }],
    unfiledCount: 0, tags: [], stats: { total: 1, thisWeek: 1 }, fetchedAt: Date.now() + 100,
  });
  vi.mocked(createPromptAction).mockResolvedValueOnce({ ok: true, id: bookmark.id, bookmark });
  await user.click(button("保存"));
  expect(createPromptAction).toHaveBeenCalledWith("owner", expect.objectContaining({ folderId: "new", title: "草稿" }));
  expect(await screen.findByText("资料")).toBeVisible();
  expect(readCollectionDataset).toHaveBeenCalledTimes(2);
});

it("requires enough body text and fills a blank title without saving", async () => {
  const user = setup();
  await user.click(button("新建 Prompt"));
  const extract = await screen.findByRole("button", { name: "AI 提取" });
  await user.click(extract);
  expect(notifyFailure).toHaveBeenCalledWith({ message: expect.stringContaining("正文内容太短") });
  expect(generateTitleAction).not.toHaveBeenCalled();
  const body = "根据文章提炼三个主要论点";
  await user.type(screen.getByLabelText("提示词正文"), body);
  let finish!: (value: { ok: true; value: string }) => void;
  vi.mocked(generateTitleAction).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  await user.click(extract);
  expect(generateTitleAction).toHaveBeenCalledWith("owner", { kind: "prompt", content: body });
  expect(button("提取中…")).toBeDisabled();
  expect(screen.getByLabelText("标题")).toBeDisabled();
  expect(button("保存")).toBeDisabled();
  await act(async () => finish({ ok: true, value: "文章论点提炼" }));
  expect(screen.getByLabelText("标题")).toHaveValue("文章论点提炼");
  expect(toast.success).toHaveBeenCalledWith("已提取标题");
  expect(createPromptAction).not.toHaveBeenCalled();
});

it("confirms replacement, preserves titles on failure and allows retry", async () => {
  const user = setup();
  await user.click(button("编辑 文章提纲"));
  const extract = await screen.findByRole("button", { name: "AI 提取" });
  await user.click(extract);
  await user.keyboard("{Escape}");
  expect(screen.getByLabelText("标题")).toHaveValue(prompt.title);
  expect(generateTitleAction).not.toHaveBeenCalled();
  const failure = { ok: false as const, message: "请先在设置中添加 DeepSeek 账户" };
  vi.mocked(generateTitleAction).mockResolvedValueOnce(failure).mockResolvedValueOnce({ ok: true, value: "新标题" });
  await user.click(extract);
  await user.click(button("覆盖"));
  expect(notifyFailure).toHaveBeenCalledWith(failure);
  expect(screen.getByLabelText("标题")).toHaveValue(prompt.title);
  await user.click(extract);
  await user.click(button("覆盖"));
  expect(screen.getByLabelText("标题")).toHaveValue("新标题");
  expect(updatePromptAction).not.toHaveBeenCalled();
});

it("ignores a late result after closing and reopening the editor", async () => {
  const user = setup();
  await user.click(button("新建 Prompt"));
  await user.type(await screen.findByLabelText("提示词正文"), "分析文章中的核心观点");
  let finish!: (value: { ok: true; value: string }) => void;
  vi.mocked(generateTitleAction).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  await user.click(button("AI 提取"));
  await user.keyboard("{Escape}");
  await user.click(button("放弃"));
  await user.click(button("新建 Prompt"));
  await act(async () => finish({ ok: true, value: "过期标题" }));
  expect(screen.getByLabelText("标题")).toHaveValue("");
  expect(toast.success).not.toHaveBeenCalled();
});

it("closes PromptEditorDialog on backdrop click when clean and confirms when dirty", async () => {
  const user = setup();
  await user.click(button("新建 Prompt"));
  const cleanDialog = await screen.findByRole("dialog", { name: "新建 Prompt" });
  fireEvent.pointerDown(cleanDialog);
  fireEvent.click(cleanDialog);
  expect(screen.queryByRole("dialog", { name: "新建 Prompt" })).toBeNull();

  await user.click(button("新建 Prompt"));
  const dirtyDialog = await screen.findByRole("dialog", { name: "新建 Prompt" });
  await user.type(screen.getByLabelText("标题"), "未保存标题");
  fireEvent.pointerDown(dirtyDialog);
  fireEvent.click(dirtyDialog);
  expect(screen.getByRole("dialog", { name: "放弃未保存的修改？" })).toBeVisible();

  await user.click(button("继续编辑"));
  expect(screen.queryByRole("dialog", { name: "放弃未保存的修改？" })).toBeNull();
  expect(screen.getByLabelText("标题")).toHaveValue("未保存标题");

  fireEvent.pointerDown(dirtyDialog);
  fireEvent.click(dirtyDialog);
  await user.click(button("放弃"));
  expect(screen.queryByRole("dialog", { name: "新建 Prompt" })).toBeNull();
});
