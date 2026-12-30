import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Folder } from "@/server/db/bookmarks";
import {
  clearCollectionCache,
  getCollectionCache,
  setCollectionCache,
} from "@/features/collection/components/collection-cache";

const mocks = vi.hoisted(() => ({
  createFolderAction: vi.fn(),
  previewSite: vi.fn(),
  createBookmarkAction: vi.fn(),
  updateBookmarkAction: vi.fn(),
  generateSiteIntroAction: vi.fn(),
  refresh: vi.fn(),
  push: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh, push: mocks.push }),
}));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }),
}));
vi.mock("../actions", () => ({
  createFolderAction: mocks.createFolderAction,
  createBookmarkAction: mocks.createBookmarkAction,
  updateBookmarkAction: mocks.updateBookmarkAction,
}));
vi.mock("../reads", () => ({ previewSite: mocks.previewSite }));
vi.mock("@/features/settings/actions", () => ({
  generateSiteIntroAction: mocks.generateSiteIntroAction,
}));

import { QuickSave } from "./quick-save";
import { broadcastChange } from "@/lib/cache-sync";
vi.mock("@/lib/cache-sync", () => ({ broadcastChange: vi.fn() }));
import { BookmarkDialog } from "./bookmark-dialog";

const folders: Folder[] = [
  { id: "f1", name: "设计", parentId: null, position: 0, count: 2 },
  { id: "f2", name: "配色", parentId: "f1", position: 0, count: 1 },
];

function renderDialog() {
  return render(
    <BookmarkDialog userId="owner"
      kind="site"
      folders={folders}
      tagSuggestions={[]}
      editing={null}
      onClose={vi.fn()}
    />,
  );
}

describe("BookmarkDialog folder creation", () => {
  beforeEach(() => {
    clearCollectionCache();
    vi.clearAllMocks();
    mocks.createFolderAction.mockResolvedValue({ ok: true, id: "f3" });
  });

  it("creates a folder at the root when no parent is selected", async () => {
    setCollectionCache("cache-key", { items: [], total: 0, pages: 1 });
    const user = userEvent.setup();
    renderDialog();

    await user.click(screen.getByRole("button", { name: "新建文件夹" }));
    await user.type(screen.getByPlaceholderText("新文件夹名称"), "灵感");
    await user.click(screen.getByRole("button", { name: "创建" }));

    await waitFor(() => {
      expect(mocks.createFolderAction).toHaveBeenCalledWith("owner", "site", "灵感", null);
    });
    expect(getCollectionCache("cache-key")).toBeUndefined();
  });

  it("creates a subfolder under the selected parent", async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.click(screen.getByRole("button", { name: "新建文件夹" }));
    await user.click(screen.getByRole("button", { name: "选择新建文件夹的上级" }));
    await user.click(screen.getByRole("button", { name: /^设计$/ }));
    await user.type(screen.getByPlaceholderText("新文件夹名称"), "排版");
    await user.click(screen.getByRole("button", { name: "创建" }));

    await waitFor(() => {
      expect(mocks.createFolderAction).toHaveBeenCalledWith("owner", "site", "排版", "f1");
    });
  });

  it("warns about a missing or overly long quick-save link without saving a partial URL", async () => {
    render(<QuickSave userId="owner" url="" reenter title="示例" folders={folders} tagSuggestions={[]} />);
    expect(screen.getByRole("alert")).toHaveTextContent("重新粘贴");
    const input = screen.getByLabelText("链接");
    fireEvent.change(input, { target: { value: "https://example.com/" + "a".repeat(2000) } });
    expect(screen.getByRole("alert")).toHaveTextContent("2000");
    fireEvent.click(screen.getByRole("button", { name: "收藏" }));
    expect(mocks.createBookmarkAction).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "https://example.com/" } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("broadcasts a successful quick save before redirecting", async () => {
    mocks.createBookmarkAction.mockResolvedValue({ ok: true, id: "b1", bookmark: { id: "b1" } });
    render(<QuickSave userId="owner" url="https://example.com" title="示例" folders={folders} tagSuggestions={[]} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "收藏" }));
    expect(broadcastChange).toHaveBeenCalledExactlyOnceWith("owner", "site");
    expect(mocks.push).toHaveBeenCalledWith("/sites");
  });

  it("clears the collection cache after saving a bookmark", async () => {
    mocks.createBookmarkAction.mockResolvedValue({ ok: true, id: "b1", bookmark: { id: "b1" } });
    setCollectionCache("cache-key", { items: [], total: 0, pages: 1 });
    const user = userEvent.setup();

    render(
      <BookmarkDialog userId="owner"
        kind="site"
        folders={folders}
        tagSuggestions={[]}
        editing={null}
        initial={{ url: "https://example.com", title: "示例" }}
        onClose={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "收藏" }));

    await waitFor(() => expect(mocks.createBookmarkAction).toHaveBeenCalledTimes(1));
    expect(getCollectionCache("cache-key")).toBeUndefined();
  });

  it("passes the list row through onSaved without a separate router refresh", async () => {
    mocks.createBookmarkAction.mockResolvedValue({ ok: true, id: "b1", bookmark: { id: "b1" } });
    const onSaved = vi.fn();
    const user = userEvent.setup();

    render(
      <BookmarkDialog userId="owner"
        kind="site"
        folders={folders}
        tagSuggestions={[]}
        editing={null}
        initial={{ url: "https://example.com", title: "示例" }}
        onClose={vi.fn()}
        onSaved={onSaved}
      />,
    );

    await user.click(screen.getByRole("button", { name: "收藏" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledExactlyOnceWith({ id: "b1" }));
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("does not refresh the router after creating a folder", async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.click(screen.getByRole("button", { name: "新建文件夹" }));
    await user.type(screen.getByPlaceholderText("新文件夹名称"), "灵感");
    await user.click(screen.getByRole("button", { name: "创建" }));

    await waitFor(() => {
      expect(screen.queryByPlaceholderText("新文件夹名称")).not.toBeInTheDocument();
    });
    expect(mocks.createFolderAction).toHaveBeenCalledTimes(1);
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});

it("keeps the existing title and URL visible until preview finishes", async () => {
  const preview = {
    url: "https://example.com/final",
    title: "新标题",
    summary: null,
    siteName: null,
    faviconUrl: null,
    coverUrl: null,
  };
  let complete!: (result: { ok: true; preview: typeof preview }) => void;
  mocks.previewSite.mockReturnValueOnce(new Promise((resolve) => { complete = resolve; }));
  const user = userEvent.setup();

  render(
    <BookmarkDialog userId="owner"
      kind="site"
      folders={folders}
      tagSuggestions={[]}
      editing={null}
      initial={{ url: "https://example.com", title: "旧标题" }}
      onClose={vi.fn()}
    />,
  );

  await user.click(screen.getByRole("button", { name: "读取" }));
  expect(screen.getByRole("button", { name: "读取中" })).toBeDisabled();
  expect(screen.getByLabelText("标题")).toHaveValue("旧标题");
  expect(screen.getByLabelText("链接")).toHaveValue("https://example.com");
  expect(mocks.previewSite).toHaveBeenCalledWith("owner", "https://example.com");

  await act(async () => { complete({ ok: true, preview }); });
  expect(screen.getByLabelText("标题")).toHaveValue("新标题");
  expect(screen.getByLabelText("链接")).toHaveValue("https://example.com/final");
});

describe("BookmarkDialog slow requests", () => {
  const preview = { url: "https://example.com/old", title: "旧标题", summary: "旧摘要",
    siteName: "旧站点", faviconUrl: null, coverUrl: null };

  it("locks editable fields and secondary actions until saving finishes, retaining input on failure", async () => {
    const pending = Promise.withResolvers<unknown>();
    mocks.createBookmarkAction.mockReturnValueOnce(pending.promise);
    const user = userEvent.setup();
    renderDialog();
    fireEvent.change(screen.getByLabelText("链接"), { target: { value: preview.url } });
    await user.type(screen.getByLabelText("标题"), "原始标题");
    await user.type(screen.getByLabelText("备注"), "原始备注");
    await user.click(screen.getByRole("button", { name: "收藏" }));
    for (const label of ["标题", "摘要", "备注", "AI 生成备注", "新建文件夹"]) {
      expect(screen.getByLabelText(label)).toBeDisabled();
    }
    await act(async () => pending.resolve({ ok: false, message: "保存失败" }));
    expect(screen.getByLabelText("备注")).toHaveValue("原始备注");
    expect(screen.getByLabelText("标题")).toHaveValue("原始标题");
    expect(screen.getByLabelText("备注")).toBeEnabled();
  });

  it("ignores a late preview after switching URLs, including its hidden metadata", async () => {
    const pending = Promise.withResolvers<unknown>();
    mocks.previewSite.mockReturnValueOnce(pending.promise);
    mocks.createBookmarkAction.mockResolvedValueOnce({ ok: true, bookmark: {} });
    const user = userEvent.setup();
    renderDialog();
    fireEvent.change(screen.getByLabelText("链接"), { target: { value: preview.url } });
    await user.click(screen.getByRole("button", { name: "读取" }));
    fireEvent.change(screen.getByLabelText("链接"), { target: { value: "https://example.com/new" } });
    await user.type(screen.getByLabelText("标题"), "新标题");
    await act(async () => pending.resolve({ ok: true, preview }));
    expect(screen.getByLabelText("链接")).toHaveValue("https://example.com/new");
    expect(screen.getByLabelText("标题")).toHaveValue("新标题");
    await user.click(screen.getByRole("button", { name: "收藏" }));
    expect(mocks.createBookmarkAction).toHaveBeenLastCalledWith("owner", expect.objectContaining({ siteName: null, summary: null }));
  });

  it("preserves hand edits while reading a pasted link and starts in the selected folder and tag", async () => {
    const pending = Promise.withResolvers<unknown>();
    mocks.previewSite.mockReturnValueOnce(pending.promise);
    mocks.createBookmarkAction.mockResolvedValueOnce({ ok: true, bookmark: {} });
    const user = userEvent.setup();
    render(<BookmarkDialog userId="owner" kind="site" folders={folders} editing={null} defaultFolder="f2"
      defaultTag="设计" tagSuggestions={[]} onClose={vi.fn()} />);
    await user.click(screen.getByLabelText("链接"));
    await user.paste(preview.url);
    expect(mocks.previewSite).toHaveBeenLastCalledWith("owner", preview.url);
    await user.type(screen.getByLabelText("标题"), "手写标题");
    await act(async () => pending.resolve({ ok: true, preview }));
    expect(screen.getByLabelText("标题")).toHaveValue("手写标题");
    expect(screen.getByLabelText("摘要")).toHaveValue(preview.summary);
    await user.click(screen.getByRole("button", { name: "收藏" }));
    expect(mocks.createBookmarkAction).toHaveBeenLastCalledWith("owner", expect.objectContaining({ folderId: "f2", tags: ["设计"] }));
  });
});

describe("BookmarkDialog dialog layers", () => {
  it("closes only the AI overwrite confirmation on the first Escape", async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(
      <BookmarkDialog userId="owner"
        kind="site"
        folders={folders}
        tagSuggestions={[]}
        editing={{
          id: "b1",
          kind: "site",
          externalId: null,
          folderId: null,
          url: "https://example.com",
          title: "示例",
          summary: null,
          note: "已有备注",
          tags: [],
          siteName: null,
          faviconUrl: null,
          coverUrl: null,
          meta: {},
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        }}
        onClose={onClose}
      />,
    );

    await user.click(screen.getByRole("button", { name: "AI 生成备注" }));
    expect(screen.getByText("覆盖当前备注")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByText("覆盖当前备注")).not.toBeInTheDocument(),
    );
    expect(onClose).not.toHaveBeenCalled();

    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes on backdrop click when clean and asks confirmation when dirty", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const { unmount } = render(
      <BookmarkDialog userId="owner"
        kind="site"
        folders={[]}
        tagSuggestions={[]}
        editing={null}
        onClose={onClose}
      />,
    );

    const cleanDialog = await screen.findByRole("dialog");
    expect(cleanDialog.querySelector(".modal-panel--structured")).not.toBeNull();
    expect(cleanDialog.querySelector(".modal-header")).not.toBeNull();
    expect(cleanDialog.querySelector(".modal-body")).not.toBeNull();
    expect(cleanDialog.querySelector(".modal-footer")).not.toBeNull();
    fireEvent.pointerDown(cleanDialog);
    fireEvent.click(cleanDialog);
    expect(onClose).toHaveBeenCalledTimes(1);
    unmount();

    onClose.mockClear();
    render(
      <BookmarkDialog userId="owner"
        kind="site"
        folders={[]}
        tagSuggestions={[]}
        editing={null}
        onClose={onClose}
      />,
    );
    const dirtyDialog = await screen.findByRole("dialog");
    await user.type(screen.getByLabelText("标题"), "草稿标题");
    fireEvent.pointerDown(dirtyDialog);
    fireEvent.click(dirtyDialog);
    expect(screen.getByText("放弃未保存的修改？")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "继续编辑" }));
    expect(screen.queryByText("放弃未保存的修改？")).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.pointerDown(dirtyDialog);
    fireEvent.click(dirtyDialog);
    await user.click(screen.getByRole("button", { name: "放弃" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("ignores IME composing Enter in the inline new folder input", async () => {
    mocks.createFolderAction.mockClear();
    mocks.createFolderAction.mockResolvedValueOnce({ ok: true, id: "f-new" });
    const user = userEvent.setup();
    render(
      <BookmarkDialog userId="owner"
        kind="site"
        folders={[]}
        tagSuggestions={[]}
        editing={null}
        onClose={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "新建文件夹" }));
    const input = screen.getByPlaceholderText("新文件夹名称");
    await user.type(input, "工具");

    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    fireEvent.keyDown(input, { key: "Enter", keyCode: 229 });
    expect(mocks.createFolderAction).not.toHaveBeenCalled();

    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() =>
      expect(mocks.createFolderAction).toHaveBeenCalledWith("owner", "site", "工具", null),
    );
  });
});
