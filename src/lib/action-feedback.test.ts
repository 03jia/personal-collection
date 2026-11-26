import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { toastError } = vi.hoisted(() => ({
  toastError: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { error: toastError },
}));

import { loginHref, notifyFailure } from "./action-feedback";

describe("action feedback", () => {
  beforeEach(() => {
    toastError.mockReset();
    window.history.replaceState({}, "", "/sites?folder=design");
  });

  afterEach(() => {
    window.history.replaceState({}, "", "/");
  });

  it("shows one actionable toast for an expired session", () => {
    notifyFailure({ message: "登录状态已失效，请重新登录", code: "UNAUTHENTICATED" });

    expect(toastError).toHaveBeenCalledWith(
      "登录状态已失效",
      expect.objectContaining({
        id: "session-expired",
        description: "重新登录后会回到当前页面。",
        duration: Infinity,
        action: expect.objectContaining({ label: "重新登录" }),
      }),
    );
  });

  it("passes through other failure messages", () => {
    notifyFailure({ message: "已存在同名文件夹", code: "FOLDER_NAME_TAKEN" });

    expect(toastError).toHaveBeenCalledWith("已存在同名文件夹");
  });

  it("keeps the current path and query in the login link", () => {
    expect(loginHref()).toBe("/login?next=%2Fsites%3Ffolder%3Ddesign");
  });
});
