import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FolderDialog } from "./folder-dialog";

describe("FolderDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("submits only once when Enter is pressed repeatedly", async () => {
    const onSubmit = vi.fn(() => new Promise<{ ok: true }>(() => {}));
    const user = userEvent.setup();

    render(
      <FolderDialog mode="create" onCancel={vi.fn()} onSubmit={onSubmit} />,
    );

    const dialog = screen.getByRole("dialog");
    expect(dialog.querySelector(".modal-panel--structured")).not.toBeNull();
    expect(dialog.querySelector(".modal-header")).not.toBeNull();
    expect(dialog.querySelector(".modal-body")).not.toBeNull();
    expect(dialog.querySelector(".modal-footer")).not.toBeNull();

    const input = screen.getByRole("textbox", { name: "文件夹名称" });
    await user.type(input, "设计");
    await user.keyboard("{Enter}{Enter}{Enter}");

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith("设计");
    expect(input).toBeDisabled();
  });

  it("preserves the folder name and announces how to recover after a network failure", async () => {
    const onSubmit = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ ok: true });
    const user = userEvent.setup();
    render(<FolderDialog mode="create" onCancel={vi.fn()} onSubmit={onSubmit} />);
    const input = screen.getByRole("textbox", { name: "文件夹名称" });
    await user.type(input, "新名字{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("检查网络");
    expect(input).toHaveValue("新名字");
    await user.click(input);
    await user.keyboard("{Enter}");
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });

  it("shows the failure message returned by the action", async () => {
    const onSubmit = vi.fn().mockResolvedValue({ ok: false, message: "已存在同名文件夹" });
    const user = userEvent.setup();

    render(
      <FolderDialog mode="create" onCancel={vi.fn()} onSubmit={onSubmit} />,
    );

    await user.type(screen.getByRole("textbox", { name: "文件夹名称" }), "设计");
    await user.keyboard("{Enter}");

    expect(await screen.findByText("已存在同名文件夹")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "文件夹名称" })).not.toBeDisabled();
  });

  it("shows the parent picker only when creating a folder", () => {
    const onSubmit = vi.fn();
    const { rerender } = render(
      <FolderDialog
        mode="create"
        parentPicker={<div>上级选择器</div>}
        onCancel={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    expect(screen.getByText("上级选择器")).toBeInTheDocument();

    rerender(
      <FolderDialog
        mode="rename"
        parentPicker={<div>上级选择器</div>}
        onCancel={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    expect(screen.queryByText("上级选择器")).not.toBeInTheDocument();
  });

  it("does not submit an empty name", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();

    render(
      <FolderDialog mode="rename" initialName="设计" onCancel={vi.fn()} onSubmit={onSubmit} />,
    );

    await user.clear(screen.getByRole("textbox", { name: "文件夹名称" }));
    await user.keyboard("{Enter}");

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("ignores Enter while IME composition is active", async () => {
    const onSubmit = vi.fn().mockResolvedValue({ ok: true });
    const user = userEvent.setup();

    render(<FolderDialog mode="create" onCancel={vi.fn()} onSubmit={onSubmit} />);

    const input = screen.getByRole("textbox", { name: "文件夹名称" });
    await user.type(input, "设计");

    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    fireEvent.keyDown(input, { key: "Enter", keyCode: 229 });
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith("设计");
  });
});
