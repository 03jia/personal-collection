import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthForm } from "./auth-form";

vi.mock("next/link", () => ({ default: "a" }));
vi.mock("../actions", () => ({
  loginAction: vi.fn(async () => ({ error: null })),
  registerAction: vi.fn(async () => ({ error: null })),
  resendVerificationAction: vi.fn(async () => ({ error: null })),
}));

describe("AuthForm", () => {
  beforeEach(() => vi.clearAllMocks());

  it("renders login bookplate, forgot-password link, and outside switch button by default", () => {
    render(<AuthForm next="/sites" notice="密码已重置，请用新密码登录。" />);

    expect(screen.getByRole("heading", { name: "登录" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("密码已重置，请用新密码登录。");
    expect(screen.getByLabelText("邮箱")).toBeInTheDocument();
    expect(screen.getByLabelText("密码")).toBeInTheDocument();

    const forgotLink = screen.getByRole("link", { name: "忘记密码？" });
    expect(forgotLink).toHaveAttribute("href", "/forgot");

    const switchBtn = screen.getByRole("button", { name: "注册账号" });
    expect(switchBtn.closest(".auth-bookplate")).toBeNull();
    expect(screen.queryByText(/httpOnly Cookie/)).not.toBeInTheDocument();
  });

  it("switches between login and register modes and toggles register-only fields", async () => {
    const user = userEvent.setup();
    render(<AuthForm notice="密码已重置，请用新密码登录。" />);

    await user.click(screen.getByRole("button", { name: "注册账号" }));

    expect(screen.getByRole("heading", { name: "创建账号" })).toBeInTheDocument();
    expect(screen.getByLabelText("确认密码")).toBeInTheDocument();
    expect(screen.getByLabelText("邀请码")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "忘记密码？" })).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "返回登录" }));

    expect(screen.getByRole("heading", { name: "登录" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "忘记密码？" })).toBeInTheDocument();
    expect(screen.queryByLabelText("确认密码")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("邀请码")).not.toBeInTheDocument();
  });

  it("validates email and empty password on login", async () => {
    const user = userEvent.setup();
    render(<AuthForm />);

    await user.type(screen.getByLabelText("邮箱"), "invalid-email");
    await user.click(screen.getByRole("button", { name: "进入收藏夹" }));
    expect(screen.getByText("请输入有效的邮箱地址")).toBeInTheDocument();

    await user.clear(screen.getByLabelText("邮箱"));
    await user.type(screen.getByLabelText("邮箱"), "reader@example.com");
    await user.click(screen.getByRole("button", { name: "进入收藏夹" }));
    expect(screen.getByRole("alert")).toHaveTextContent("请输入密码");
  });

  it("validates password length and confirmation match on register", async () => {
    const user = userEvent.setup();
    render(<AuthForm />);

    await user.click(screen.getByRole("button", { name: "注册账号" }));
    await user.type(screen.getByLabelText("邮箱"), "reader@example.com");
    await user.type(screen.getByLabelText("密码"), "short123");
    await user.click(screen.getByRole("button", { name: "创建账号" }));
    expect(screen.getByRole("alert")).toHaveTextContent("密码至少 10 位");

    await user.clear(screen.getByLabelText("密码"));
    await user.type(screen.getByLabelText("密码"), "strong-password-123");
    await user.type(screen.getByLabelText("确认密码"), "different-password-123");
    await user.click(screen.getByRole("button", { name: "创建账号" }));
    expect(screen.getByText("两次输入的密码不一致")).toBeInTheDocument();
  });

  it("conditionally renders the /demo link only when demoEnabled is true", () => {
    const { rerender } = render(<AuthForm next="/memos" demoEnabled={false} />);
    expect(screen.queryByRole("link", { name: /免登录体验演示/ })).not.toBeInTheDocument();

    rerender(<AuthForm demoEnabled />);
    expect(screen.getByRole("link", { name: /免登录体验演示/ })).toHaveAttribute("href", "/demo");

    rerender(<AuthForm next="/memos?status=inbox" demoEnabled />);
    expect(screen.getByRole("link", { name: /免登录体验演示/ })).toHaveAttribute(
      "href",
      "/demo?next=%2Fmemos%3Fstatus%3Dinbox",
    );
  });
});
