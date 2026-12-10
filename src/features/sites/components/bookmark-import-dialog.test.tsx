import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearCollectionCache,
  getCollectionCache,
  setCollectionCache,
} from "@/features/collection/components/collection-cache";
import { BookmarkImportDialog } from "./bookmark-import-dialog";

const mocks = vi.hoisted(() => ({
  checkExistingUrlsAction: vi.fn(),
  fetchImportMetaAction: vi.fn(),
  importBookmarksAction: vi.fn(),
  readLocalBookmarksAction: vi.fn(),
  refresh: vi.fn(),
  toastError: vi.fn(),
  toastWarning: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("../actions", () => ({
  checkExistingUrlsAction: mocks.checkExistingUrlsAction,
  fetchImportMetaAction: mocks.fetchImportMetaAction,
  importBookmarksAction: mocks.importBookmarksAction,
  listLocalBookmarkSourcesAction: vi.fn(async () => ({ ok: true, sources: [] })),
  readLocalBookmarksAction: mocks.readLocalBookmarksAction,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));

vi.mock("sonner", () => ({
  toast: {
    error: mocks.toastError,
    warning: mocks.toastWarning,
    success: mocks.toastSuccess,
  },
}));

const FILE = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<DL><p>
  <DT><H3>设计</H3>
  <DL><p>
    <DT><A HREF="https://example.com/a">A</A>
    <DT><A HREF="https://example.com/b">B</A>
  </DL><p>
</DL><p>`;

const TWO_FOLDERS = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<DL><p>
  <DT><H3>设计</H3>
  <DL><p>
    <DT><A HREF="https://example.com/a">A</A>
    <DT><A HREF="https://example.com/b">B</A>
  </DL><p>
  <DT><H3>工具</H3>
  <DL><p>
    <DT><A HREF="https://example.com/c">C</A>
  </DL><p>
</DL><p>`;

function fileWith(count: number): string {
  const items = Array.from(
    { length: count },
    (_, index) =>
      `    <DT><A HREF="https://example.com/${index}">Bookmark ${index}</A>`,
  ).join("\n");
  return `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<DL><p>
  <DT><H3>导入</H3>
  <DL><p>
${items}
  </DL><p>
</DL><p>`;
}

async function selectFile(text = FILE) {
  const user = userEvent.setup();
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  await user.upload(input, new File([text], "bookmarks.html", { type: "text/html" }));
  return user;
}

function metaResult(urls: string[], failed: string[] = []) {
  const failedSet = new Set(failed);
  return {
    ok: true as const,
    results: urls.map((url) => ({
      url,
      title: url.endsWith("/a") ? "新标题 A" : url.split("/").pop() || url,
      summary: null,
      siteName: null,
      faviconUrl: null,
      coverUrl: null,
      failed: failedSet.has(url),
    })),
  };
}

describe("BookmarkImportDialog", () => {
  beforeEach(() => {
    clearCollectionCache();
    vi.clearAllMocks();
    mocks.checkExistingUrlsAction.mockResolvedValue({ ok: true, existing: [] });
    mocks.importBookmarksAction.mockResolvedValue({
      ok: true,
      created: 2,
      skipped: 0,
      foldersCreated: 1,
    });
  });

  it("shows failed metadata on a confirmation step and does not write until confirmed", async () => {
    setCollectionCache("cache-key", { items: [], total: 0, pages: 1 });
    mocks.fetchImportMetaAction.mockResolvedValue(
      metaResult(["https://example.com/a", "https://example.com/b"], [
        "https://example.com/b",
      ]),
    );

    render(<BookmarkImportDialog onClose={vi.fn()} />);
    const user = await selectFile();
    await user.click(await screen.findByRole("button", { name: /获取 2 条页面信息/ }));

    expect(await screen.findByText("页面信息读取完成")).toBeInTheDocument();
    expect(screen.getByText(/成功 1 条，失败 1 条/)).toBeInTheDocument();
    expect(mocks.importBookmarksAction).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /确认导入 2 条/ }));
    await waitFor(() => expect(mocks.importBookmarksAction).toHaveBeenCalledTimes(1));
    expect(screen.getByText(/导入完成/)).toBeInTheDocument();
    await waitFor(() => expect(getCollectionCache("cache-key")).toBeUndefined());
  });

  it("retries only failed metadata and then imports after confirmation", async () => {
    mocks.fetchImportMetaAction
      .mockResolvedValueOnce(
        metaResult(["https://example.com/a", "https://example.com/b"], [
          "https://example.com/b",
        ]),
      )
      .mockResolvedValueOnce(metaResult(["https://example.com/b"]));

    render(<BookmarkImportDialog onClose={vi.fn()} />);
    const user = await selectFile();
    await user.click(await screen.findByRole("button", { name: /获取 2 条页面信息/ }));

    await screen.findByText("页面信息读取完成");
    await user.click(screen.getByRole("button", { name: "重试失败项" }));

    await waitFor(() => expect(mocks.fetchImportMetaAction).toHaveBeenCalledTimes(2));
    expect(mocks.fetchImportMetaAction.mock.calls[1][0]).toEqual([
      { url: "https://example.com/b", title: "B" },
    ]);
    expect(await screen.findByText(/成功 2 条/)).toBeInTheDocument();
    expect(mocks.importBookmarksAction).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /确认导入 2 条/ }));
    await waitFor(() => expect(mocks.importBookmarksAction).toHaveBeenCalledTimes(1));
  });

  it("allows cancelling metadata fetching without writing", async () => {
    let resolveFetch: (value: ReturnType<typeof metaResult>) => void = () => {};
    mocks.fetchImportMetaAction.mockReturnValue(
      new Promise((resolve) => {
        resolveFetch = resolve;
      }),
    );

    render(<BookmarkImportDialog onClose={vi.fn()} />);
    const user = await selectFile();
    await user.click(await screen.findByRole("button", { name: /获取 2 条页面信息/ }));

    expect(await screen.findByText(/正在获取页面信息/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "取消获取" }));

    expect(screen.getByRole("button", { name: /获取 2 条页面信息/ })).toBeEnabled();
    expect(mocks.importBookmarksAction).not.toHaveBeenCalled();
    resolveFetch(metaResult(["https://example.com/a", "https://example.com/b"]));
  });

  it("ignores a late result from a cancelled metadata run after restarting", async () => {
    const pending: ((value: ReturnType<typeof metaResult>) => void)[] = [];
    mocks.fetchImportMetaAction.mockImplementation(
      () =>
        new Promise((resolve) => {
          pending.push(resolve);
        }),
    );

    render(<BookmarkImportDialog onClose={vi.fn()} />);
    const user = await selectFile();
    await user.click(await screen.findByRole("button", { name: /获取 2 条页面信息/ }));
    await waitFor(() => expect(pending).toHaveLength(1));

    await user.click(screen.getByRole("button", { name: "取消获取" }));
    await user.click(screen.getByRole("button", { name: /获取 2 条页面信息/ }));
    await waitFor(() => expect(pending).toHaveLength(2));

    pending[0](metaResult(["https://example.com/a", "https://example.com/b"]));
    expect(screen.queryByText("页面信息读取完成")).not.toBeInTheDocument();
    expect(screen.getByText(/正在获取页面信息/)).toBeInTheDocument();

    pending[1](metaResult(["https://example.com/a", "https://example.com/b"]));
    expect(await screen.findByText("页面信息读取完成")).toBeInTheDocument();
  });

  it("keeps close available while metadata is loading", async () => {
    let resolveFetch: (value: ReturnType<typeof metaResult>) => void = () => {};
    mocks.fetchImportMetaAction.mockReturnValue(
      new Promise((resolve) => {
        resolveFetch = resolve;
      }),
    );
    const onClose = vi.fn();

    render(<BookmarkImportDialog onClose={onClose} />);
    const user = await selectFile();
    await user.click(await screen.findByRole("button", { name: /获取 2 条页面信息/ }));

    const close = screen.getByRole("button", { name: "关闭" });
    expect(close).toBeEnabled();
    await user.click(close);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mocks.importBookmarksAction).not.toHaveBeenCalled();
    resolveFetch(metaResult(["https://example.com/a", "https://example.com/b"]));
  });

  it("ignores Escape while writing imported bookmarks", async () => {
    let resolveImport: (value: {
      ok: true;
      created: number;
      skipped: number;
      foldersCreated: number;
    }) => void = () => {};
    mocks.importBookmarksAction.mockReturnValue(
      new Promise((resolve) => {
        resolveImport = resolve;
      }),
    );
    const onClose = vi.fn();

    render(<BookmarkImportDialog onClose={onClose} />);
    const user = await selectFile();
    await user.click(await screen.findByRole("checkbox", { name: /读取页面信息/ }));
    await user.click(screen.getByRole("button", { name: /导入 2 条/ }));
    expect(await screen.findByText("正在写入收藏")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText("正在写入收藏")).toBeInTheDocument();

    resolveImport({ ok: true, created: 2, skipped: 0, foldersCreated: 1 });
    await screen.findByText(/导入完成/);
  });

  it("reports metadata progress by bookmark count and runs two batches concurrently", async () => {
    const pending: {
      entries: { url: string; title: string }[];
      resolve: (value: ReturnType<typeof metaResult>) => void;
    }[] = [];
    mocks.fetchImportMetaAction.mockImplementation(
      (entries: { url: string; title: string }[]) =>
        new Promise((resolve) => {
          pending.push({ entries, resolve });
        }),
    );

    render(<BookmarkImportDialog onClose={vi.fn()} />);
    const user = await selectFile(fileWith(26));
    await user.click(await screen.findByRole("button", { name: /获取 26 条页面信息/ }));

    await waitFor(() => expect(pending).toHaveLength(2));
    expect(pending[0].entries).toHaveLength(25);
    expect(pending[1].entries).toHaveLength(1);

    pending[0].resolve(metaResult(pending[0].entries.map((entry) => entry.url)));
    expect(await screen.findByText(/已完成 25\/26 条 · 批次 1\/2/)).toBeInTheDocument();

    pending[1].resolve(metaResult(pending[1].entries.map((entry) => entry.url)));
    expect(await screen.findByText("页面信息读取完成")).toBeInTheDocument();
  });

  it("only fetches metadata for the folders that stay selected", async () => {
    mocks.fetchImportMetaAction.mockResolvedValue(
      metaResult(["https://example.com/a", "https://example.com/b"]),
    );

    render(<BookmarkImportDialog onClose={vi.fn()} />);
    const user = await selectFile(TWO_FOLDERS);

    await user.click(await screen.findByRole("checkbox", { name: "选择文件夹 工具" }));
    expect(screen.getByRole("button", { name: /获取 2 条页面信息/ })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /获取 2 条页面信息/ }));
    await waitFor(() => expect(mocks.fetchImportMetaAction).toHaveBeenCalledTimes(1));
    expect(mocks.fetchImportMetaAction.mock.calls[0][0]).toEqual([
      { url: "https://example.com/a", title: "A" },
      { url: "https://example.com/b", title: "B" },
    ]);
    expect(await screen.findByRole("button", { name: /确认导入 2 条/ })).toBeInTheDocument();
  });

  it("marks a folder as partially selected when one of its bookmarks is unchecked", async () => {
    render(<BookmarkImportDialog onClose={vi.fn()} />);
    const user = await selectFile(TWO_FOLDERS);

    await user.click(await screen.findByRole("checkbox", { name: "选择 A" }));

    const folder = screen.getByRole("checkbox", {
      name: "选择文件夹 设计",
    }) as HTMLInputElement;
    expect(folder.checked).toBe(false);
    expect(folder.indeterminate).toBe(true);
    expect(screen.getByRole("button", { name: /获取 2 条页面信息/ })).toBeInTheDocument();
  });

  it("clears and restores the whole selection", async () => {
    render(<BookmarkImportDialog onClose={vi.fn()} />);
    const user = await selectFile(TWO_FOLDERS);

    await screen.findByRole("checkbox", { name: "选择文件夹 设计" });
    await user.click(screen.getByRole("button", { name: "清空" }));
    expect(screen.getByRole("button", { name: /获取 0 条页面信息/ })).toBeDisabled();
    expect(screen.getByText("没有选中任何条目")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "全选" }));
    expect(screen.getByRole("button", { name: /获取 3 条页面信息/ })).toBeEnabled();
  });

  it("writes only the selected entries when metadata fetching is off", async () => {
    render(<BookmarkImportDialog onClose={vi.fn()} />);
    const user = await selectFile(TWO_FOLDERS);

    await user.click(await screen.findByRole("checkbox", { name: /读取页面信息/ }));
    await user.click(screen.getByRole("checkbox", { name: "选择文件夹 工具" }));
    await user.click(screen.getByRole("button", { name: /导入 2 条/ }));

    await waitFor(() => expect(mocks.importBookmarksAction).toHaveBeenCalledTimes(1));
    expect(
      mocks.importBookmarksAction.mock.calls[0][0].map((entry: { url: string }) => entry.url),
    ).toEqual(["https://example.com/a", "https://example.com/b"]);
    expect(mocks.fetchImportMetaAction).not.toHaveBeenCalled();
  });

  it("imports directly when metadata fetching is turned off", async () => {
    render(<BookmarkImportDialog onClose={vi.fn()} />);
    const user = await selectFile();

    await user.click(await screen.findByRole("checkbox", { name: /读取页面信息/ }));
    await user.click(screen.getByRole("button", { name: /导入 2 条/ }));

    await waitFor(() => expect(mocks.importBookmarksAction).toHaveBeenCalledTimes(1));
    expect(mocks.fetchImportMetaAction).not.toHaveBeenCalled();
  });

  it("reloads the list once after importing without a router refresh", async () => {
    const onImported = vi.fn();
    render(<BookmarkImportDialog onClose={vi.fn()} onImported={onImported} />);
    const user = await selectFile();

    await user.click(await screen.findByRole("checkbox", { name: /读取页面信息/ }));
    await user.click(screen.getByRole("button", { name: /导入 2 条/ }));
    await screen.findByText(/导入完成/);

    expect(onImported).toHaveBeenCalledTimes(1);
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("still refreshes the router when an import request throws", async () => {
    mocks.importBookmarksAction.mockRejectedValue(new Error("network"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const onImported = vi.fn();
    render(<BookmarkImportDialog onClose={vi.fn()} onImported={onImported} />);
    const user = await selectFile();

    await user.click(await screen.findByRole("checkbox", { name: /读取页面信息/ }));
    await user.click(screen.getByRole("button", { name: /导入 2 条/ }));

    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));
    expect(onImported).toHaveBeenCalledTimes(1);
    consoleError.mockRestore();
  });
});
