import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Folder } from "@/server/db/bookmarks";

const mocks = vi.hoisted(() => ({
  createFolderAction: vi.fn(),
  previewSiteAction: vi.fn(),
  createBookmarkAction: vi.fn(),
  updateBookmarkAction: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }),
}));
vi.mock("../actions", () => ({
  createFolderAction: mocks.createFolderAction,
  previewSiteAction: mocks.previewSiteAction,
  createBookmarkAction: mocks.createBookmarkAction,
  updateBookmarkAction: mocks.updateBookmarkAction,
}));
vi.mock("@/features/settings/actions", () => ({
  generateSiteIntroAction: vi.fn(),
}));

import { BookmarkDialog } from "./bookmark-dialog";

const folders: Folder[] = [
  { id: "f1", name: "设计", parentId: null, position: 0, count: 2 },
  { id: "f2", name: "配色", parentId: "f1", position: 0, count: 1 },
];

function renderDialog() {
  return render(
    <BookmarkDialog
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
    vi.clearAllMocks();
    mocks.createFolderAction.mockResolvedValue({ ok: true, id: "f3" });
  });

  it("creates a folder at the root when no parent is selected", async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.click(screen.getByRole("button", { name: "新建文件夹" }));
    await user.type(screen.getByPlaceholderText("新文件夹名称"), "灵感");
    await user.click(screen.getByRole("button", { name: "创建" }));

    await waitFor(() => {
      expect(mocks.createFolderAction).toHaveBeenCalledWith("site", "灵感", null);
    });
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
      expect(mocks.createFolderAction).toHaveBeenCalledWith("site", "排版", "f1");
    });
  });
});
