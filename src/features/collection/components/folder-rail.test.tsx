import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FolderRail } from "./folder-rail";
import {
  clearCollectionCache,
  getCollectionCache,
  setCollectionCache,
} from "./collection-cache";

const mocks = vi.hoisted(() => ({
  createFolderAction: vi.fn(),
  renameFolderAction: vi.fn(),
  deleteFolderAction: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("@/features/sites/actions", () => ({
  createFolderAction: mocks.createFolderAction,
  renameFolderAction: mocks.renameFolderAction,
  deleteFolderAction: mocks.deleteFolderAction,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

describe("FolderRail", () => {
  beforeEach(() => {
    clearCollectionCache();
    vi.clearAllMocks();
  });

  it("creates only one folder when Enter is pressed repeatedly", async () => {
    mocks.createFolderAction.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();

    render(<FolderRail kind="site" folders={[]} selected={null} onSelect={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "新建文件夹" }));
    const input = screen.getByRole("textbox", { name: "文件夹名称" });
    await user.type(input, "设计");
    await user.keyboard("{Enter}{Enter}{Enter}");

    expect(mocks.createFolderAction).toHaveBeenCalledTimes(1);
    expect(mocks.createFolderAction).toHaveBeenCalledWith("site", "设计", null);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("does not create a folder when Escape cancels the draft", async () => {
    mocks.createFolderAction.mockResolvedValue({ ok: true, id: "folder-1" });
    const user = userEvent.setup();

    render(<FolderRail kind="site" folders={[]} selected={null} onSelect={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "新建文件夹" }));
    const input = screen.getByRole("textbox", { name: "文件夹名称" });
    await user.type(input, "设计");
    await user.keyboard("{Escape}");

    expect(screen.queryByRole("textbox", { name: "文件夹名称" })).not.toBeInTheDocument();
    expect(mocks.createFolderAction).not.toHaveBeenCalled();
  });

  it("creates a subfolder from a folder row", async () => {
    mocks.createFolderAction.mockResolvedValue({ ok: true, id: "folder-2" });
    const user = userEvent.setup();

    render(
      <FolderRail
        kind="site"
        folders={[{ id: "folder-1", name: "设计", parentId: null, count: 0 }]}
        selected={null}
        onSelect={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "在「设计」中新建子文件夹" }));
    await user.type(screen.getByRole("textbox", { name: "文件夹名称" }), "灵感");
    await user.keyboard("{Enter}");

    expect(mocks.createFolderAction).toHaveBeenCalledWith("site", "灵感", "folder-1");
  });

  it("clears the collection cache after creating a folder", async () => {
    mocks.createFolderAction.mockResolvedValue({ ok: true, id: "folder-2" });
    setCollectionCache("cache-key", { items: [], total: 0, pages: 1 });
    const user = userEvent.setup();

    render(<FolderRail kind="site" folders={[]} selected={null} onSelect={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "新建文件夹" }));
    await user.type(screen.getByRole("textbox", { name: "文件夹名称" }), "设计");
    await user.keyboard("{Enter}");

    expect(getCollectionCache("cache-key")).toBeUndefined();
  });

  it("shows folder counts and marks the current folder", () => {
    render(
      <FolderRail
        kind="site"
        folders={[
          { id: "folder-1", name: "设计", parentId: null, count: 15 },
          { id: "folder-2", name: "灵感", parentId: null, count: 3 },
        ]}
        selected="folder-1"
        onSelect={vi.fn()}
      />,
    );

    const current = screen.getByRole("button", { name: "设计" });
    expect(current).toHaveAttribute("aria-current", "page");
    expect(current.closest(".folder-tree-row")).toHaveClass("is-active");
    expect(screen.getByText("15")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "灵感" })).not.toHaveAttribute("aria-current");
  });

  it("adds a created folder before selecting it", async () => {
    mocks.createFolderAction.mockResolvedValue({ ok: true, id: "folder-2" });
    const order: string[] = [];
    const onFolderCreated = vi.fn(() => order.push("created"));
    const onSelect = vi.fn(() => order.push("select"));
    const user = userEvent.setup();

    render(
      <FolderRail
        kind="site"
        folders={[]}
        selected={null}
        onSelect={onSelect}
        onFolderCreated={onFolderCreated}
      />,
    );

    await user.click(screen.getByRole("button", { name: "新建文件夹" }));
    await user.type(screen.getByRole("textbox", { name: "文件夹名称" }), "设计");
    await user.keyboard("{Enter}");

    expect(onFolderCreated).toHaveBeenCalledWith({
      id: "folder-2",
      name: "设计",
      parentId: null,
    });
    expect(onSelect).toHaveBeenCalledWith("folder-2");
    expect(order).toEqual(["created", "select"]);
  });

  it("removes a deleted folder without a separate router refresh", async () => {
    mocks.deleteFolderAction.mockResolvedValue({ ok: true });
    const order: string[] = [];
    const onFolderDeleted = vi.fn(() => order.push("deleted"));
    const onSelect = vi.fn(() => order.push("select"));
    mocks.refresh.mockImplementation(() => order.push("refresh"));
    const user = userEvent.setup();

    render(
      <FolderRail
        kind="site"
        folders={[{ id: "folder-1", name: "设计", parentId: null, count: 0 }]}
        selected="folder-1"
        onSelect={onSelect}
        onFolderDeleted={onFolderDeleted}
      />,
    );

    await user.click(screen.getByRole("button", { name: "删除文件夹" }));
    await user.click(screen.getByRole("button", { name: "删除" }));

    expect(onFolderDeleted).toHaveBeenCalledWith("folder-1");
    expect(order).toEqual(["deleted", "select"]);
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("does not refresh the router after creating a folder", async () => {
    mocks.createFolderAction.mockResolvedValue({ ok: true, id: "folder-2" });
    const onSelect = vi.fn();
    const user = userEvent.setup();

    render(<FolderRail kind="site" folders={[]} selected={null} onSelect={onSelect} />);

    await user.click(screen.getByRole("button", { name: "新建文件夹" }));
    await user.type(screen.getByRole("textbox", { name: "文件夹名称" }), "设计");
    await user.keyboard("{Enter}");

    expect(onSelect).toHaveBeenCalledWith("folder-2");
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});
