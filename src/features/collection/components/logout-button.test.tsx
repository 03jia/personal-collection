import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LogoutButton } from "./logout-button";

const mocks = vi.hoisted(() => {
  const order: string[] = [];
  return {
    order,
    logoutAction: vi.fn<(userId: string, data?: FormData) => Promise<void>>(async () => {
      order.push("logout");
    }),
    clearCollectionCache: vi.fn(() => {
      order.push("clear");
    }),
    clearMemoCache: vi.fn(() => { order.push("clear-memos"); }),
    clearMemoDrafts: vi.fn(() => { order.push("clear-drafts"); }),
    countLocalMemos: vi.fn(async () => 0),
  };
});

vi.mock("@/features/auth/actions", () => ({
  logoutAction: mocks.logoutAction,
}));

vi.mock("./collection-cache", () => ({
  clearCollectionCache: mocks.clearCollectionCache,
}));
vi.mock("@/features/memos/components/memo-cache", () => ({ clearMemoCache: mocks.clearMemoCache }));
vi.mock("@/features/memos/draft-storage", () => ({ clearMemoDrafts: mocks.clearMemoDrafts }));
vi.mock("@/features/memos/local-outbox", () => ({ countLocalMemos: mocks.countLocalMemos }));

describe("LogoutButton", () => {
  beforeEach(() => {
    mocks.order.length = 0;
    mocks.logoutAction.mockClear();
    mocks.clearCollectionCache.mockClear();
    mocks.clearMemoCache.mockClear();
    mocks.clearMemoDrafts.mockClear();
    mocks.countLocalMemos.mockResolvedValue(0);
  });

  it("offers a labeled action for the account page without changing the logout guard", async () => {
    const user = userEvent.setup();
    render(<LogoutButton userId="owner" variant="text" />);
    await user.click(screen.getByRole("button", { name: "退出登录" }));
    await waitFor(() => expect(mocks.logoutAction).toHaveBeenCalledTimes(1));
  });

  it("warns about pending local records and preserves them when logout is confirmed", async () => {
    mocks.countLocalMemos.mockResolvedValue(2);
    const user = userEvent.setup();
    render(<LogoutButton userId="owner" collapsed={false} />);
    await user.click(screen.getByRole("button", { name: "退出登录" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("未同步的随记");
    expect(mocks.logoutAction).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "取消" }));
    expect(mocks.clearMemoDrafts).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "退出登录" }));
    await user.click(await screen.findByRole("button", { name: "保留本机记录并退出" }));
    await waitFor(() => expect(mocks.logoutAction).toHaveBeenCalledTimes(1));
  });

  it("clears the collection cache before calling the logout action", async () => {
    const user = userEvent.setup();
    render(<LogoutButton userId="owner" collapsed={false} />);

    await user.click(screen.getByRole("button", { name: "退出登录" }));

    await waitFor(() => expect(mocks.order).toEqual(["clear", "clear-memos", "clear-drafts", "logout"]));
    expect(mocks.logoutAction).toHaveBeenCalledTimes(1);
    expect(mocks.logoutAction).toHaveBeenCalledWith("owner", expect.any(FormData));
  });
});
