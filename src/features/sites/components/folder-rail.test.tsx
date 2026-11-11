import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FolderRail } from "./folder-rail";

const mocks = vi.hoisted(() => ({
  createFolderAction: vi.fn(),
  renameFolderAction: vi.fn(),
  deleteFolderAction: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("../actions", () => ({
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
    vi.clearAllMocks();
  });

  it("creates only one folder when Enter is pressed repeatedly", async () => {
    mocks.createFolderAction.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();

    render(<FolderRail kind="site" folders={[]} selected={null} onSelect={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "新建文件夹" }));
    const input = screen.getByPlaceholderText("文件夹名称");
    await user.type(input, "设计");
    await user.keyboard("{Enter}{Enter}{Enter}");

    expect(mocks.createFolderAction).toHaveBeenCalledTimes(1);
    expect(mocks.createFolderAction).toHaveBeenCalledWith("site", "设计", null);
    expect(input).toBeDisabled();
  });

  it("does not create a folder when Escape cancels the draft", async () => {
    mocks.createFolderAction.mockResolvedValue({ ok: true, id: "folder-1" });
    const user = userEvent.setup();

    render(<FolderRail kind="site" folders={[]} selected={null} onSelect={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "新建文件夹" }));
    const input = screen.getByPlaceholderText("文件夹名称");
    await user.type(input, "设计");
    await user.keyboard("{Escape}");
    await user.tab();

    expect(screen.queryByPlaceholderText("文件夹名称")).not.toBeInTheDocument();
    expect(mocks.createFolderAction).not.toHaveBeenCalled();
  });
});
