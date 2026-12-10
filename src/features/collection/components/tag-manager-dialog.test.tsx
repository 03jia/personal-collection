import { render, screen, waitFor } from "@testing-library/react";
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
      <TagManagerDialog
        kind="site"
        tags={[{ name: "old", count: 2 }]}
        onClose={vi.fn()}
        onChanged={onChanged}
      />,
    );

    await user.click(screen.getByRole("button", { name: "重命名" }));
    const input = screen.getByLabelText("把标签 old 重命名为");
    await user.clear(input);
    await user.type(input, "new");
    await user.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => {
      expect(mocks.renameTagAction).toHaveBeenCalledWith("site", "old", "new");
    });
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(getCollectionCache("cache-key")).toBeUndefined();
  });

  it("leaves the refresh to onChanged instead of the router", async () => {
    const onChanged = vi.fn();
    const user = userEvent.setup();

    render(
      <TagManagerDialog
        kind="site"
        tags={[{ name: "old", count: 2 }]}
        onClose={vi.fn()}
        onChanged={onChanged}
      />,
    );

    await user.click(screen.getByRole("button", { name: "重命名" }));
    const input = screen.getByLabelText("把标签 old 重命名为");
    await user.clear(input);
    await user.type(input, "new");
    await user.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});
