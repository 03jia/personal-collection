import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BookmarkImportDialog } from "./bookmark-import-dialog";

const mocks = vi.hoisted(() => ({
  checkExistingUrlsAction: vi.fn(),
  fetchImportMetaAction: vi.fn(),
  importBookmarksAction: vi.fn(),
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

async function selectFile() {
  const user = userEvent.setup();
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  await user.upload(input, new File([FILE], "bookmarks.html", { type: "text/html" }));
  return user;
}

describe("BookmarkImportDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkExistingUrlsAction.mockResolvedValue({ ok: true, existing: [] });
    mocks.importBookmarksAction.mockResolvedValue({
      ok: true,
      created: 2,
      skipped: 0,
      foldersCreated: 1,
    });
  });

  it("retries failed metadata once, then imports and warns about what stayed failed", async () => {
    mocks.fetchImportMetaAction.mockResolvedValue({
      ok: true,
      results: [
        { url: "https://example.com/a", title: "A", summary: null, failed: false },
        { url: "https://example.com/b", title: "B", summary: null, failed: true },
      ],
    });

    render(<BookmarkImportDialog onClose={vi.fn()} />);
    const user = await selectFile();
    await user.click(await screen.findByRole("button", { name: /导入 2 条/ }));

    await waitFor(() => expect(mocks.importBookmarksAction).toHaveBeenCalledTimes(1));
    expect(mocks.fetchImportMetaAction).toHaveBeenCalledTimes(2);
    expect(mocks.toastWarning).toHaveBeenCalledWith(expect.stringContaining("1"));
    expect(screen.getByText(/导入完成/)).toBeInTheDocument();
  });

  it("skips metadata fetching when the option is turned off", async () => {
    render(<BookmarkImportDialog onClose={vi.fn()} />);
    const user = await selectFile();

    await user.click(await screen.findByRole("checkbox", { name: /读取页面信息/ }));
    await user.click(screen.getByRole("button", { name: /导入 2 条/ }));

    await waitFor(() => expect(mocks.importBookmarksAction).toHaveBeenCalledTimes(1));
    expect(mocks.fetchImportMetaAction).not.toHaveBeenCalled();
  });
});
