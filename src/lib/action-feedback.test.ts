import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { toastError, toastInfo } = vi.hoisted(() => ({
  toastError: vi.fn(),
  toastInfo: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { error: toastError, info: toastInfo },
}));

import { loginHref, notifyFailure } from "./action-feedback";

describe("action feedback", () => {
  beforeEach(() => {
    toastError.mockReset();
    toastInfo.mockReset();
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

  it("never offers a partial link on sign-in from an expired quick-save form", () => {
    window.history.replaceState({}, "", "/save?url=https://example.test/" + "x".repeat(600));
    expect(loginHref()).toBe("/login?next=%2Fsave%3Freenter%3D1");
  });

  it("passes through other failure messages", () => {
    notifyFailure({ message: "已存在同名文件夹", code: "FOLDER_NAME_TAKEN" });

    expect(toastError).toHaveBeenCalledWith("已存在同名文件夹");
  });

  it("offers a reload for an account change without suggesting an unrelated login", () => {
    notifyFailure({ message: "账号已切换，请刷新页面后重试", code: "UNAUTHENTICATED" });
    expect(toastError).toHaveBeenCalledWith("账号已切换", expect.objectContaining({
      duration: Infinity, action: expect.objectContaining({ label: "刷新页面" }),
    }));
  });

  it("uses an info toast for demo read-only responses", () => {
    notifyFailure({ message: "演示模式仅支持浏览，无法保存修改", code: "DEMO_READ_ONLY" });

    expect(toastInfo).toHaveBeenCalledWith("演示模式仅支持浏览，无法保存修改");
    expect(toastError).not.toHaveBeenCalled();
  });

  it("keeps the current path and query in the login link", () => {
    expect(loginHref()).toBe("/login?next=%2Fsites%3Ffolder%3Ddesign");
  });
});
