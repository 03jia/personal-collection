import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { listBookmarksAction } from "@/features/collection/actions";
import type { Bookmark, Folder } from "@/server/db/bookmarks";
import { clearCollectionCache } from "./collection-cache";
import { FolderNavMenu } from "./folder-nav-menu";

vi.mock("@/features/sites/actions", () => ({ createFolderAction: vi.fn(), renameFolderAction: vi.fn(), deleteFolderAction: vi.fn() }));
vi.mock("@/features/collection/actions", () => ({ listBookmarksAction: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const folders: Folder[] = [
  { id: "design", name: "设计", parentId: null, position: 0, count: 3 },
  { id: "ref", name: "参考", parentId: "design", position: 0, count: 1 },
];

const figma: Bookmark = {
  id: "b1", kind: "site", externalId: null, folderId: "design", url: "https://figma.com/", title: "Figma",
  summary: null, note: null, tags: [], siteName: "Figma", faviconUrl: null, coverUrl: null, meta: {},
  createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z",
};

function setup() {
  const onFolder = vi.fn();
  render(<FolderNavMenu kind="site" userId="u1" folders={folders} current={null} unfiledCount={2} sort="recent" onFolder={onFolder} />);
  return { onFolder, user: userEvent.setup() };
}

const item = (name: RegExp) => screen.getByRole("menuitem", { name });

beforeEach(() => {
  clearCollectionCache();
  vi.mocked(listBookmarksAction).mockReset();
  vi.mocked(listBookmarksAction).mockResolvedValue({ ok: true, items: [figma], total: 1 } as never);
});

describe("FolderNavMenu", () => {
  it("lists root folders and the unfiled view without loading bookmarks up front", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "文件夹" }));
    expect(item(/^设计/)).toHaveTextContent("3");
    expect(item(/^未分类/)).toHaveTextContent("2");
    expect(screen.queryByRole("menuitem", { name: /^参考/ })).toBeNull();
    expect(listBookmarksAction).not.toHaveBeenCalled();
  });

  it("expands a folder into its subfolders and lazily loaded direct bookmarks", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "文件夹" }));
    item(/^设计/).focus();
    await user.keyboard("{ArrowRight}");
    const sub = within(screen.getByRole("menu", { name: "设计" }));
    expect(sub.getByRole("menuitem", { name: /^参考/ })).toBeInTheDocument();
    const link = await sub.findByRole("menuitem", { name: /Figma/ });
    expect(link).toHaveAttribute("href", "https://figma.com/");
    expect(link).toHaveAttribute("target", "_blank");
    expect(listBookmarksAction).toHaveBeenCalledTimes(1);
    expect(listBookmarksAction).toHaveBeenCalledWith(
      expect.objectContaining({ expectedUserId: "u1", folderIds: ["design"], unfiled: false, q: "", tag: null, page: 1 }),
    );
  });

  it("enters a folder on click and closes the menu", async () => {
    const { user, onFolder } = setup();
    await user.click(screen.getByRole("button", { name: "文件夹" }));
    await user.click(item(/^未分类/));
    expect(onFolder).toHaveBeenCalledWith(expect.any(String));
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  });

  it("opens folder management dialogs without closing the menu", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "文件夹" }));
    await user.click(screen.getByRole("button", { name: "新建文件夹" }));
    expect(screen.getByRole("dialog", { name: "新建文件夹" })).toBeInTheDocument();
    expect(screen.getByRole("menu", { name: "文件夹" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "删除「设计」" })).toBeInTheDocument();
  });
});
