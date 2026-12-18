import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Confirm } from "./confirm";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

describe("Confirm", () => {
  it("renders a dialog in a portal outside the scrollable parent", () => {
    const { container } = render(
      <Confirm title="删除文件夹" message="确认删除？" onCancel={vi.fn()} onConfirm={vi.fn()} />,
    );

    const dialog = screen.getByRole("dialog", { name: "删除文件夹" });
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(container).not.toContainElement(dialog);
    expect(document.body).toContainElement(dialog);
  });

  it("focuses the cancel button when opened", async () => {
    render(
      <Confirm title="删除文件夹" message="确认删除？" onCancel={vi.fn()} onConfirm={vi.fn()} />,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "取消" })).toHaveFocus();
    });
  });

  it("uses centered backdrop and confirm panel classes across viewports", () => {
    render(
      <Confirm title="删除文件夹" message="确认删除？" onCancel={vi.fn()} onConfirm={vi.fn()} />,
    );

    const dialog = screen.getByRole("dialog", { name: "删除文件夹" });
    expect(dialog).toHaveClass("modal-backdrop", "modal-backdrop--center");
    expect(dialog.querySelector(".modal-panel")).toHaveClass("modal-panel--confirm");
  });
});
