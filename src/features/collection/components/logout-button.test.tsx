import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LogoutButton } from "./logout-button";

const mocks = vi.hoisted(() => {
  const order: string[] = [];
  return {
    order,
    logoutAction: vi.fn(async (_data?: FormData) => {
      order.push("logout");
    }),
    clearCollectionCache: vi.fn(() => {
      order.push("clear");
    }),
    clearMemoCache: vi.fn(() => { order.push("clear-memos"); }),
    clearMemoDrafts: vi.fn(() => { order.push("clear-drafts"); }),
  };
});

vi.mock("@/features/auth/actions", () => ({
  logoutAction: mocks.logoutAction,
}));

vi.mock("./collection-cache", () => ({
  clearCollectionCache: mocks.clearCollectionCache,
}));
vi.mock("@/features/memos/components/memo-cache", () => ({ clearMemoCache: mocks.clearMemoCache }));
vi.mock("@/features/memos/components/use-memo-draft", () => ({ clearMemoDrafts: mocks.clearMemoDrafts }));

describe("LogoutButton", () => {
  beforeEach(() => {
    mocks.order.length = 0;
    mocks.logoutAction.mockClear();
    mocks.clearCollectionCache.mockClear();
    mocks.clearMemoCache.mockClear();
    mocks.clearMemoDrafts.mockClear();
  });

  it("clears the collection cache before calling the logout action", async () => {
    const user = userEvent.setup();
    render(<LogoutButton collapsed={false} />);

    await user.click(screen.getByRole("button", { name: "退出登录" }));

    await waitFor(() => expect(mocks.order).toEqual(["clear", "clear-memos", "clear-drafts", "logout"]));
    expect(mocks.logoutAction).toHaveBeenCalledTimes(1);
    expect(mocks.logoutAction.mock.calls[0][0]).toBeInstanceOf(FormData);
  });
});
