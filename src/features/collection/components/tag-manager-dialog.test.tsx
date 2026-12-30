import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TagManagerDialog } from "./tag-manager-dialog";
import {
  clearCollectionCache,
  getCollectionCache,
  setCollectionCache,
} from "./collection-cache";

const mocks = vi.hoisted(() => ({
  renameTagAction: vi.fn(),
  deleteTagAction: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("@/features/collection/actions", () => ({
  renameTagAction: mocks.renameTagAction,
  deleteTagAction: mocks.deleteTagAction,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

describe("TagManagerDialog cache invalidation", () => {
  beforeEach(() => {
    clearCollectionCache();
    vi.clearAllMocks();
    mocks.renameTagAction.mockResolvedValue({ ok: true, updated: 1 });
  });

  it("clears the collection cache after renaming a tag", async () => {
    const onChanged = vi.fn();
    setCollectionCache("cache-key", { items: [], total: 0, pages: 1 });
    const user = userEvent.setup();

    render(
      <TagManagerDialog userId="owner"
        kind="site"
        tags={[{ name: "old", count: 2 }]}
        onClose={vi.fn()}
        onChanged={onChanged}
      />,
    );

    const dialog = screen.getByRole("dialog");
    expect(dialog.querySelector(".modal-panel--structured")).not.toBeNull();
    expect(dialog.querySelector(".modal-header")).not.toBeNull();
    expect(dialog.querySelector(".modal-body")).not.toBeNull();
    expect(dialog.querySelector(".modal-footer")).not.toBeNull();

    await user.click(screen.getByRole("button", { name: "重命名" }));
    const input = screen.getByLabelText("把标签 old 重命名为");
    await user.clear(input);
    await user.type(input, "new");
    await user.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => {
      expect(mocks.renameTagAction).toHaveBeenCalledWith("owner", "site", "old", "new");
    });
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(getCollectionCache("cache-key")).toBeUndefined();
  });

  it("leaves the refresh to onChanged instead of the router", async () => {
    const onChanged = vi.fn();
    const user = userEvent.setup();

    render(
      <TagManagerDialog userId="owner"
        kind="site"
        tags={[{ name: "old", count: 2 }]}
        onClose={vi.fn()}
        onChanged={onChanged}
      />,
    );

    const dialog = screen.getByRole("dialog");
    expect(dialog.querySelector(".modal-panel--structured")).not.toBeNull();
    expect(dialog.querySelector(".modal-header")).not.toBeNull();
    expect(dialog.querySelector(".modal-body")).not.toBeNull();
    expect(dialog.querySelector(".modal-footer")).not.toBeNull();

    await user.click(screen.getByRole("button", { name: "重命名" }));
    const input = screen.getByLabelText("把标签 old 重命名为");
    await user.clear(input);
    await user.type(input, "new");
    await user.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("prevents form submission on IME composing Enter while renaming a tag", async () => {
    const user = userEvent.setup();
    render(
      <TagManagerDialog userId="owner"
        kind="site"
        tags={[{ name: "old", count: 2 }]}
        onClose={vi.fn()}
        onChanged={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "重命名" }));
    const input = screen.getByLabelText("把标签 old 重命名为");
    const composingEnter = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(composingEnter, "isComposing", { value: true });
    input.dispatchEvent(composingEnter);

    expect(composingEnter.defaultPrevented).toBe(true);
    expect(mocks.renameTagAction).not.toHaveBeenCalled();

    const key229 = new KeyboardEvent("keydown", {
      key: "Enter",
      keyCode: 229,
      bubbles: true,
      cancelable: true,
    });
    input.dispatchEvent(key229);
    expect(key229.defaultPrevented).toBe(true);
    expect(mocks.renameTagAction).not.toHaveBeenCalled();

    fireEvent.submit(input.closest("form")!);
    await waitFor(() => expect(mocks.renameTagAction).toHaveBeenCalledTimes(1));
  });
});
