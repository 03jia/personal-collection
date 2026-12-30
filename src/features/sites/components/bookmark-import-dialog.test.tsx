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
  checkExistingUrls: vi.fn(),
  fetchImportMeta: vi.fn(),
  importBookmarksAction: vi.fn(),
  refresh: vi.fn(),
  toastError: vi.fn(),
  toastWarning: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("../actions", () => ({
  importBookmarksAction: mocks.importBookmarksAction,
}));

vi.mock("../reads", async (importOriginal) => ({
  ...await importOriginal<typeof import("../reads")>(),
  checkExistingUrls: mocks.checkExistingUrls,
  fetchImportMeta: mocks.fetchImportMeta,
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
    mocks.checkExistingUrls.mockResolvedValue({ ok: true, existing: [] });
    mocks.importBookmarksAction.mockResolvedValue({
      ok: true,
      created: 2,
      skipped: 0,
      foldersCreated: 1,
    });
  });

  it("shows only file import without local browser tab and defaults fetchMeta to false", async () => {
    render(<BookmarkImportDialog userId="owner" onClose={vi.fn()} />);

    const dialog = await screen.findByRole("dialog");
    expect(dialog.querySelector(".modal-panel--structured")).not.toBeNull();
    expect(dialog.querySelector(".modal-header")).not.toBeNull();
    expect(dialog.querySelector(".modal-body")).not.toBeNull();
    expect(screen.queryByRole("tab", { name: "本机浏览器" })).not.toBeInTheDocument();
    expect(
      screen.getByText("导入浏览器导出的 HTML / JSON 书签文件，保留文件夹层级。"),
    ).toBeInTheDocument();

    await selectFile();
    const checkbox = (await screen.findByRole("checkbox", {
      name: /读取页面信息/,
    })) as HTMLInputElement;
    expect(checkbox.checked).toBe(false);
    expect(dialog.querySelector(".modal-footer")).not.toBeNull();
    expect(screen.getByRole("button", { name: /导入 2 条/ })).toBeEnabled();
  });

  it("shows batch failure reason on the confirmation step when fetchImportMeta returns an error", async () => {
    mocks.fetchImportMeta.mockResolvedValue({
      ok: false,
      message: "请求过于频繁，请稍后再试",
    });

    render(<BookmarkImportDialog userId="owner" onClose={vi.fn()} />);
    const user = await selectFile();
    await user.click(await screen.findByRole("checkbox", { name: /读取页面信息/ }));
    await user.click(screen.getByRole("button", { name: /获取 2 条页面信息/ }));

    expect(await screen.findByText("页面信息读取完成")).toBeInTheDocument();
    expect(screen.getByText(/成功 0 条，失败 2 条/)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("失败原因：请求过于频繁，请稍后再试");
  });

  it("shows failed metadata on a confirmation step and does not write until confirmed", async () => {
    setCollectionCache("cache-key", { items: [], total: 0, pages: 1 });
    mocks.fetchImportMeta.mockResolvedValue(
      metaResult(["https://example.com/a", "https://example.com/b"], [
        "https://example.com/b",
      ]),
    );

    render(<BookmarkImportDialog userId="owner" onClose={vi.fn()} />);
    const user = await selectFile();
    await user.click(await screen.findByRole("checkbox", { name: /读取页面信息/ }));
    await user.click(screen.getByRole("button", { name: /获取 2 条页面信息/ }));

    expect(await screen.findByText("页面信息读取完成")).toBeInTheDocument();
    expect(screen.getByText(/成功 1 条，失败 1 条/)).toBeInTheDocument();
    expect(mocks.importBookmarksAction).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /确认导入 2 条/ }));
    await waitFor(() => expect(mocks.importBookmarksAction).toHaveBeenCalledTimes(1));
    expect(screen.getByText(/导入完成/)).toBeInTheDocument();
    await waitFor(() => expect(getCollectionCache("cache-key")).toBeUndefined());
  });

  it("retries only failed metadata and then imports after confirmation", async () => {
    mocks.fetchImportMeta
      .mockResolvedValueOnce(
        metaResult(["https://example.com/a", "https://example.com/b"], [
          "https://example.com/b",
        ]),
      )
      .mockResolvedValueOnce(metaResult(["https://example.com/b"]));

    render(<BookmarkImportDialog userId="owner" onClose={vi.fn()} />);
    const user = await selectFile();
    await user.click(await screen.findByRole("checkbox", { name: /读取页面信息/ }));
    await user.click(screen.getByRole("button", { name: /获取 2 条页面信息/ }));

    await screen.findByText("页面信息读取完成");
    await user.click(screen.getByRole("button", { name: "重试失败项" }));

    await waitFor(() => expect(mocks.fetchImportMeta).toHaveBeenCalledTimes(2));
    expect(mocks.fetchImportMeta.mock.calls[1][1]).toEqual([
      "https://example.com/b",
    ]);
    expect(await screen.findByText(/成功 2 条/)).toBeInTheDocument();
    expect(mocks.importBookmarksAction).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /确认导入 2 条/ }));
    await waitFor(() => expect(mocks.importBookmarksAction).toHaveBeenCalledTimes(1));
  });

  it("allows cancelling metadata fetching without writing", async () => {
    let resolveFetch: (value: ReturnType<typeof metaResult>) => void = () => {};
    mocks.fetchImportMeta.mockReturnValue(
      new Promise((resolve) => {
        resolveFetch = resolve;
      }),
    );

    render(<BookmarkImportDialog userId="owner" onClose={vi.fn()} />);
    const user = await selectFile();
    await user.click(await screen.findByRole("checkbox", { name: /读取页面信息/ }));
    await user.click(screen.getByRole("button", { name: /获取 2 条页面信息/ }));

    expect(await screen.findByText(/正在获取页面信息/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "取消获取" }));

    expect(screen.getByRole("button", { name: /获取 2 条页面信息/ })).toBeEnabled();
    expect(mocks.importBookmarksAction).not.toHaveBeenCalled();
    resolveFetch(metaResult(["https://example.com/a", "https://example.com/b"]));
  });

  it("ignores a late result from a cancelled metadata run after restarting", async () => {
    const pending: ((value: ReturnType<typeof metaResult>) => void)[] = [];
    mocks.fetchImportMeta.mockImplementation(
      () =>
        new Promise((resolve) => {
          pending.push(resolve);
        }),
    );

    render(<BookmarkImportDialog userId="owner" onClose={vi.fn()} />);
    const user = await selectFile();
    await user.click(await screen.findByRole("checkbox", { name: /读取页面信息/ }));
    await user.click(screen.getByRole("button", { name: /获取 2 条页面信息/ }));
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
    mocks.fetchImportMeta.mockReturnValue(
      new Promise((resolve) => {
        resolveFetch = resolve;
      }),
    );
    const onClose = vi.fn();

    render(<BookmarkImportDialog userId="owner" onClose={onClose} />);
    const user = await selectFile();
    await user.click(await screen.findByRole("checkbox", { name: /读取页面信息/ }));
    await user.click(screen.getByRole("button", { name: /获取 2 条页面信息/ }));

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

    render(<BookmarkImportDialog userId="owner" onClose={onClose} />);
    const user = await selectFile();
    await user.click(await screen.findByRole("button", { name: /导入 2 条/ }));
    expect(await screen.findByText("正在写入收藏")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText("正在写入收藏")).toBeInTheDocument();

    resolveImport({ ok: true, created: 2, skipped: 0, foldersCreated: 1 });
    await screen.findByText(/导入完成/);
  });

  it("reports metadata progress by bookmark count and runs two batches concurrently", async () => {
    const pending: {
      entries: string[];
      resolve: (value: ReturnType<typeof metaResult>) => void;
    }[] = [];
    mocks.fetchImportMeta.mockImplementation(
      (_owner: string, entries: string[]) =>
        new Promise((resolve) => {
          pending.push({ entries, resolve });
        }),
    );

    render(<BookmarkImportDialog userId="owner" onClose={vi.fn()} />);
    const user = await selectFile(fileWith(26));
    await user.click(await screen.findByRole("checkbox", { name: /读取页面信息/ }));
    await user.click(screen.getByRole("button", { name: /获取 26 条页面信息/ }));

    await waitFor(() => expect(pending).toHaveLength(2));
    expect(pending[0].entries).toHaveLength(25);
    expect(pending[1].entries).toHaveLength(1);

    pending[0].resolve(metaResult(pending[0].entries));
    expect(await screen.findByText(/已完成 25\/26 条 · 批次 1\/2/)).toBeInTheDocument();

    pending[1].resolve(metaResult(pending[1].entries));
    expect(await screen.findByText("页面信息读取完成")).toBeInTheDocument();
  });

  it("only fetches metadata for the folders that stay selected", async () => {
    mocks.fetchImportMeta.mockResolvedValue(
      metaResult(["https://example.com/a", "https://example.com/b"]),
    );

    render(<BookmarkImportDialog userId="owner" onClose={vi.fn()} />);
    const user = await selectFile(TWO_FOLDERS);

    await user.click(await screen.findByRole("checkbox", { name: /读取页面信息/ }));
    await user.click(screen.getByRole("checkbox", { name: "选择文件夹 工具" }));
    expect(screen.getByRole("button", { name: /获取 2 条页面信息/ })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /获取 2 条页面信息/ }));
    await waitFor(() => expect(mocks.fetchImportMeta).toHaveBeenCalledTimes(1));
    expect(mocks.fetchImportMeta.mock.calls[0][1]).toEqual([
      "https://example.com/a",
      "https://example.com/b",
    ]);
    expect(await screen.findByRole("button", { name: /确认导入 2 条/ })).toBeInTheDocument();
  });

  it("marks a folder as partially selected when one of its bookmarks is unchecked", async () => {
    render(<BookmarkImportDialog userId="owner" onClose={vi.fn()} />);
    const user = await selectFile(TWO_FOLDERS);

    await user.click(await screen.findByRole("checkbox", { name: "选择 A" }));

    const folder = screen.getByRole("checkbox", {
      name: "选择文件夹 设计",
    }) as HTMLInputElement;
    expect(folder.checked).toBe(false);
    expect(folder.indeterminate).toBe(true);
    expect(screen.getByRole("button", { name: /导入 2 条/ })).toBeInTheDocument();
  });

  it("clears and restores the whole selection", async () => {
    render(<BookmarkImportDialog userId="owner" onClose={vi.fn()} />);
    const user = await selectFile(TWO_FOLDERS);

    await screen.findByRole("checkbox", { name: "选择文件夹 设计" });
    await user.click(screen.getByRole("button", { name: "清空" }));
    expect(screen.getByRole("button", { name: /导入 0 条/ })).toBeDisabled();
    expect(screen.getByText("没有选中任何条目")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "全选" }));
    expect(screen.getByRole("button", { name: /导入 3 条/ })).toBeEnabled();
  });

  it("writes only the selected entries when metadata fetching is off", async () => {
    render(<BookmarkImportDialog userId="owner" onClose={vi.fn()} />);
    const user = await selectFile(TWO_FOLDERS);

    await user.click(await screen.findByRole("checkbox", { name: "选择文件夹 工具" }));
    await user.click(screen.getByRole("button", { name: /导入 2 条/ }));

    await waitFor(() => expect(mocks.importBookmarksAction).toHaveBeenCalledTimes(1));
    expect(
      mocks.importBookmarksAction.mock.calls[0][1].map((entry: { url: string }) => entry.url),
    ).toEqual(["https://example.com/a", "https://example.com/b"]);
    expect(mocks.fetchImportMeta).not.toHaveBeenCalled();
  });

  it("imports directly when metadata fetching is turned off", async () => {
    render(<BookmarkImportDialog userId="owner" onClose={vi.fn()} />);
    const user = await selectFile();

    await user.click(await screen.findByRole("button", { name: /导入 2 条/ }));

    await waitFor(() => expect(mocks.importBookmarksAction).toHaveBeenCalledTimes(1));
    expect(mocks.fetchImportMeta).not.toHaveBeenCalled();
  });

  it("recovers from file and lookup errors and allows choosing the same file again", async () => {
    const user = userEvent.setup();
    render(<BookmarkImportDialog userId="owner" onClose={vi.fn()} />);
    const input = screen.getByLabelText("选择书签文件");
    const file = new File([FILE], "bookmarks.html", { type: "text/html" });
    vi.spyOn(file, "text").mockRejectedValueOnce(new Error("read failed"));
    await user.upload(input, file);
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("读取文件失败，请重新选择文件"));
    expect(input).toBeEnabled();
    mocks.checkExistingUrls.mockResolvedValueOnce({ ok: false, message: "请求失败" });
    await user.upload(input, file);
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("请求失败"));
    await user.upload(input, file);
    expect(await screen.findByRole("button", { name: /导入 2 条/ })).toBeEnabled();
    expect(mocks.checkExistingUrls).toHaveBeenCalledTimes(2);
    expect(mocks.importBookmarksAction).not.toHaveBeenCalled();
  });

  it("reloads the list once after importing without a router refresh", async () => {
    const onImported = vi.fn();
    render(<BookmarkImportDialog userId="owner" onClose={vi.fn()} onImported={onImported} />);
    const user = await selectFile();

    await user.click(await screen.findByRole("button", { name: /导入 2 条/ }));
    await screen.findByText(/导入完成/);

    expect(screen.getByText(/未读取网页内容/)).toBeVisible();
    expect(screen.queryByText(/已为可访问的条目补全/)).not.toBeInTheDocument();
    expect(onImported).toHaveBeenCalledTimes(1);
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("still refreshes the router when an import request throws", async () => {
    mocks.importBookmarksAction.mockRejectedValue(new Error("network"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const onImported = vi.fn();
    render(<BookmarkImportDialog userId="owner" onClose={vi.fn()} onImported={onImported} />);
    const user = await selectFile();

    await user.click(await screen.findByRole("button", { name: /导入 2 条/ }));

    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));
    expect(onImported).toHaveBeenCalledTimes(1);
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
