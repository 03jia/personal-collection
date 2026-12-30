import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  RedirectSentinel,
  redirectMock,
  rateLimitMock,
  verifyPasswordMock,
  findUserByEmailMock,
  createUnverifiedUserMock,
  markEmailVerifiedMock,
  updatePasswordHashMock,
  sendMailMock,
  mailConfiguredMock,
  issueAuthTokenMock,
  consumeAuthTokenMock,
  createSessionMock,
  deleteUserSessionsMock,
  revalidatePathMock,
  destroySessionMock,
  getSessionUserMock,
} = vi.hoisted(() => {
  // Next 的 redirect() 会抛出一个特殊错误来中断执行；测试里照样抛出，
  // 这样能在拦截后立刻停止，而不是继续跑到后面的写库逻辑。
  class RedirectSentinel extends Error {
    url: string;
    constructor(url: string) {
      super(`NEXT_REDIRECT:${url}`);
      this.url = url;
    }
  }
  return {
  RedirectSentinel,
  redirectMock: vi.fn((url: string) => {
    throw new RedirectSentinel(url);
  }),
  rateLimitMock: vi.fn(),
  verifyPasswordMock: vi.fn(() => true),
  findUserByEmailMock: vi.fn(),
  createUnverifiedUserMock: vi.fn(async () => "user-new"),
  markEmailVerifiedMock: vi.fn(async () => {}),
  updatePasswordHashMock: vi.fn(async () => {}),
  sendMailMock: vi.fn(async () => {}),
  mailConfiguredMock: vi.fn(() => false),
  issueAuthTokenMock: vi.fn(async () => {}),
  consumeAuthTokenMock: vi.fn(),
  createSessionMock: vi.fn(async () => {}),
  deleteUserSessionsMock: vi.fn(async () => {}),
  revalidatePathMock: vi.fn(),
  destroySessionMock: vi.fn(async () => {}),
  getSessionUserMock: vi.fn(async (): Promise<{ id: string; email: string; isDemo?: boolean } | null> => null),
  };
});

vi.mock("next/navigation", () => ({ redirect: redirectMock }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "localhost:3000" }),
}));
vi.mock("@/server/auth/rate-limit", () => ({
  clientIp: vi.fn(async () => "127.0.0.1"),
  consumeRateLimit: rateLimitMock,
  rateLimitMessage: (seconds: number) =>
    `尝试过于频繁，请 ${Math.max(1, Math.ceil(seconds / 60))} 分钟后再试`,
  resetRateLimit: vi.fn(async () => {}),
  consumeFetchQuota: vi.fn(async () => true),
  FETCH_QUOTA_MESSAGE: "请求过于频繁，请稍后再试",
}));
vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));
vi.mock("@/server/db/users", () => ({
  findUserByEmail: findUserByEmailMock,
  createUnverifiedUser: createUnverifiedUserMock,
  markEmailVerified: markEmailVerifiedMock,
  updatePasswordHash: updatePasswordHashMock,
}));
vi.mock("@/server/db/auth-tokens", () => ({
  issueAuthToken: issueAuthTokenMock,
  consumeAuthToken: consumeAuthTokenMock,
  deleteUserAuthTokens: vi.fn(async () => {}),
}));
vi.mock("@/server/mail/mailer", () => ({
  mailEnabled: () => true,
  mailConfigured: mailConfiguredMock,
  sendMail: sendMailMock,
  MailError: class MailError extends Error {},
}));
vi.mock("@/server/auth/password", () => ({
  hashPassword: vi.fn((value: string) => `hashed:${value}`),
  verifyPassword: verifyPasswordMock,
}));
vi.mock("@/server/auth/session", () => ({
  createSession: createSessionMock,
  deleteUserSessions: deleteUserSessionsMock,
  destroySession: destroySessionMock,
  getSessionUser: getSessionUserMock,
}));

import {
  enterDemoAction as runEnterDemo,
  loginAction as runLogin,
  logoutAction as runLogout,
  registerAction as runRegister,
  requestPasswordResetAction as runRequestReset,
  resendVerificationAction as runResendVerify,
  resetPasswordAction as runReset,
  verifyEmailAction as runVerify,
  type AuthState,
} from "./actions";

/** 执行 Action，并吞掉 Next 的 redirect 抛出。 */
async function settle<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof RedirectSentinel) return undefined as T;
    throw error;
  }
}

const loginAction = (state: AuthState, data: FormData) => settle(() => runLogin(state, data));
const registerAction = (state: AuthState, data: FormData) => settle(() => runRegister(state, data));
const resetPasswordAction = (state: AuthState, data: FormData) =>
  settle(() => runReset(state, data));
const verifyEmailAction = (data: FormData) => settle(() => runVerify(data));

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

const verifiedUser = {
  id: "user-1",
  email: "user@example.com",
  passwordHash: "hash",
  emailVerifiedAt: new Date("2026-01-01T00:00:00Z"),
};

describe("loginAction", () => {
  beforeEach(() => {
    redirectMock.mockClear();
    verifyPasswordMock.mockReset();
    verifyPasswordMock.mockReturnValue(true);
    rateLimitMock.mockReset();
    rateLimitMock.mockResolvedValue({ ok: true });
    findUserByEmailMock.mockReset();
    findUserByEmailMock.mockResolvedValue(verifiedUser);
    createSessionMock.mockClear();
  });

  it("returns a rate limit error without checking credentials", async () => {
    rateLimitMock.mockResolvedValueOnce({ ok: false, retryAfterSeconds: 120 });

    const result = await loginAction(
      { error: null },
      form({ email: "user@example.com", password: "secret" }),
    );

    expect(result).toEqual({ error: "尝试过于频繁，请 2 分钟后再试" });
    expect(verifyPasswordMock).not.toHaveBeenCalled();
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("redirects to the validated next path after login", async () => {
    await loginAction(
      { error: null },
      form({
        email: "user@example.com",
        password: "secret",
        next: "/save?url=https%3A%2F%2Fexample.com",
      }),
    );

    expect(redirectMock).toHaveBeenCalledWith("/save?url=https%3A%2F%2Fexample.com");
  });

  it("falls back to /sites for an external next path", async () => {
    await loginAction(
      { error: null },
      form({ email: "user@example.com", password: "secret", next: "//evil.example" }),
    );

    expect(redirectMock).toHaveBeenCalledWith("/sites");
  });

  it("goes straight to /sites when no next path is given", async () => {
    await loginAction(
      { error: null },
      form({ email: "user@example.com", password: "secret" }),
    );

    expect(redirectMock).toHaveBeenCalledWith("/sites");
  });

  it("blocks an account that has not verified its email", async () => {
    findUserByEmailMock.mockResolvedValue({ ...verifiedUser, emailVerifiedAt: null });

    const result = await loginAction(
      { error: null },
      form({ email: "user@example.com", password: "secret" }),
    );

    expect(result.error).toContain("尚未验证");
    expect(createSessionMock).not.toHaveBeenCalled();
    expect(redirectMock).not.toHaveBeenCalled();
  });
});

describe("registerAction", () => {
  beforeEach(() => {
    redirectMock.mockClear();
    rateLimitMock.mockReset();
    rateLimitMock.mockResolvedValue({ ok: true });
    findUserByEmailMock.mockReset();
    findUserByEmailMock.mockResolvedValue(null);
    createUnverifiedUserMock.mockClear();
    issueAuthTokenMock.mockClear();
    sendMailMock.mockClear();
    process.env.SIGNUP_INVITE_CODE = "INVITE";
  });

  it("creates an unverified account and returns a pending state", async () => {
    const result = await registerAction(
      { error: null },
      form({
        email: "New@Example.com",
        password: "longpassword",
        confirmPassword: "longpassword",
        invite: "INVITE",
      }),
    );

    expect(createUnverifiedUserMock).toHaveBeenCalledWith("new@example.com", "hashed:longpassword");
    expect(issueAuthTokenMock).toHaveBeenCalledWith(
      "user-new",
      "verify_email",
      expect.any(String),
      24 * 60 * 60 * 1000,
    );
    expect(sendMailMock).toHaveBeenCalledWith(
      expect.objectContaining({ to: "new@example.com", subject: "验证你的邮箱" }),
    );
    expect(result.error).toBeNull();
    expect(result.pendingEmail).toBe("new@example.com");
    expect(result.devLink).toMatch(/^http:\/\/localhost:3000\/verify\?token=/);
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("keeps the pending panel when the verification mail fails to send", async () => {
    sendMailMock.mockRejectedValueOnce(new Error("resend down"));

    const result = await registerAction(
      { error: null },
      form({
        email: "new@example.com",
        password: "longpassword",
        confirmPassword: "longpassword",
        invite: "INVITE",
      }),
    );

    expect(result.error).toBe("验证邮件发送失败，请稍后重新发送");
    expect(result.pendingEmail).toBe("new@example.com");
  });

  it("reports a concurrent duplicate as already registered", async () => {
    createUnverifiedUserMock.mockRejectedValueOnce(Object.assign(new Error("dup"), { code: "23505" }));

    const result = await registerAction(
      { error: null },
      form({
        email: "new@example.com",
        password: "longpassword",
        confirmPassword: "longpassword",
        invite: "INVITE",
      }),
    );

    expect(result).toEqual({ error: "该邮箱已注册" });
  });

  it("hides the dev link once a real mail channel is configured", async () => {
    mailConfiguredMock.mockReturnValueOnce(true);

    const result = await registerAction(
      { error: null },
      form({
        email: "new@example.com",
        password: "longpassword",
        confirmPassword: "longpassword",
        invite: "INVITE",
      }),
    );

    expect(result.pendingEmail).toBe("new@example.com");
    expect(result.devLink).toBeNull();
  });

  it("rejects a wrong invite code before creating the account", async () => {
    const result = await registerAction(
      { error: null },
      form({
        email: "new@example.com",
        password: "longpassword",
        confirmPassword: "longpassword",
        invite: "WRONG",
      }),
    );

    expect(result).toEqual({ error: "邀请码不正确" });
    expect(createUnverifiedUserMock).not.toHaveBeenCalled();
  });

  it("counts a wrong invite in its own bucket, not the registration quota", async () => {
    await registerAction(
      { error: null },
      form({
        email: "new@example.com",
        password: "longpassword",
        confirmPassword: "longpassword",
        invite: "WRONG",
      }),
    );

    expect(rateLimitMock.mock.calls.map((call) => call[0].bucket)).toEqual(["register-invite"]);
  });

  it("stops invite guessing once the invite bucket is exhausted", async () => {
    rateLimitMock.mockImplementation(async (input: { bucket: string }) =>
      input.bucket === "register-invite"
        ? { ok: false, retryAfterSeconds: 300 }
        : { ok: true },
    );

    const result = await registerAction(
      { error: null },
      form({
        email: "new@example.com",
        password: "longpassword",
        confirmPassword: "longpassword",
        invite: "WRONG",
      }),
    );

    expect(result).toEqual({ error: "尝试过于频繁，请 5 分钟后再试" });
    expect(createUnverifiedUserMock).not.toHaveBeenCalled();
  });

  it("does not spend the registration quota on an email that is already taken", async () => {
    findUserByEmailMock.mockResolvedValue(verifiedUser);

    const result = await registerAction(
      { error: null },
      form({
        email: "user@example.com",
        password: "longpassword",
        confirmPassword: "longpassword",
        invite: "INVITE",
      }),
    );

    expect(result).toEqual({ error: "该邮箱已注册" });
    expect(rateLimitMock).not.toHaveBeenCalled();
  });

  it("does not count malformed input against any quota", async () => {
    const result = await registerAction(
      { error: null },
      form({ email: "new@example.com", password: "short", confirmPassword: "short", invite: "INVITE" }),
    );

    expect(result).toEqual({ error: "邮箱格式不正确，或密码少于 10 位" });
    expect(rateLimitMock).not.toHaveBeenCalled();
  });

  it("blocks account creation when the registration quota is used up", async () => {
    rateLimitMock.mockImplementation(async (input: { bucket: string }) =>
      input.bucket === "register-ip" ? { ok: false, retryAfterSeconds: 600 } : { ok: true },
    );

    const result = await registerAction(
      { error: null },
      form({
        email: "new@example.com",
        password: "longpassword",
        confirmPassword: "longpassword",
        invite: "INVITE",
      }),
    );

    expect(result).toEqual({ error: "尝试过于频繁，请 10 分钟后再试" });
    expect(createUnverifiedUserMock).not.toHaveBeenCalled();
  });
});

describe("verifyEmailAction", () => {
  beforeEach(() => {
    redirectMock.mockClear();
    consumeAuthTokenMock.mockReset();
    markEmailVerifiedMock.mockClear();
    createSessionMock.mockClear();
  });

  it("marks the email verified, signs in and redirects", async () => {
    consumeAuthTokenMock.mockResolvedValue("user-1");

    await verifyEmailAction(form({ token: "raw-token" }));

    expect(consumeAuthTokenMock).toHaveBeenCalledWith(expect.any(String), "verify_email");
    expect(markEmailVerifiedMock).toHaveBeenCalledWith("user-1");
    expect(createSessionMock).toHaveBeenCalledWith("user-1");
    expect(redirectMock).toHaveBeenCalledWith("/sites");
  });

  it("sends back to the invalid state when the token cannot be consumed", async () => {
    consumeAuthTokenMock.mockResolvedValue(null);

    await verifyEmailAction(form({ token: "raw-token" }));

    expect(markEmailVerifiedMock).not.toHaveBeenCalled();
    expect(createSessionMock).not.toHaveBeenCalled();
    expect(redirectMock).toHaveBeenCalledWith("/verify?state=invalid");
  });
});

describe("resetPasswordAction", () => {
  beforeEach(() => {
    redirectMock.mockClear();
    consumeAuthTokenMock.mockReset();
    updatePasswordHashMock.mockClear();
    markEmailVerifiedMock.mockClear();
    deleteUserSessionsMock.mockClear();
  });

  it("updates the password and clears every session", async () => {
    consumeAuthTokenMock.mockResolvedValue("user-1");

    await resetPasswordAction(
      { error: null },
      form({ token: "raw-token", password: "newpassword1", confirmPassword: "newpassword1" }),
    );

    expect(updatePasswordHashMock).toHaveBeenCalledWith("user-1", "hashed:newpassword1");
    expect(deleteUserSessionsMock).toHaveBeenCalledWith("user-1");
    expect(redirectMock).toHaveBeenCalledWith("/login?reset=1");
  });

  it("does not touch the password when the link is invalid", async () => {
    consumeAuthTokenMock.mockResolvedValue(null);

    const result = await resetPasswordAction(
      { error: null },
      form({ token: "raw-token", password: "newpassword1", confirmPassword: "newpassword1" }),
    );

    expect(result.error).toContain("链接无效");
    expect(updatePasswordHashMock).not.toHaveBeenCalled();
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("rejects a short password before consuming the token", async () => {
    const result = await resetPasswordAction(
      { error: null },
      form({ token: "raw-token", password: "short", confirmPassword: "short" }),
    );

    expect(result).toEqual({ error: "新密码至少 10 位" });
    expect(consumeAuthTokenMock).not.toHaveBeenCalled();
  });
});

describe("session changes clear the client router cache", () => {
  // 路由缓存（staleTimes.dynamic = 30）只在 Action 调用 revalidatePath 或改动 cookie 时整体清空；
  // 切换账号前必须先 revalidate 再跳转，否则可能显示上一个账号的页面。
  beforeEach(() => {
    revalidatePathMock.mockClear();
    redirectMock.mockClear();
    rateLimitMock.mockReset();
    rateLimitMock.mockResolvedValue({ ok: true });
    verifyPasswordMock.mockReset();
    verifyPasswordMock.mockReturnValue(true);
    findUserByEmailMock.mockReset();
    findUserByEmailMock.mockResolvedValue(verifiedUser);
    consumeAuthTokenMock.mockReset();
    consumeAuthTokenMock.mockResolvedValue("user-1");
    destroySessionMock.mockClear();
  });

  function expectLayoutRevalidatedBeforeRedirect() {
    expect(revalidatePathMock).toHaveBeenCalledWith("/", "layout");
    expect(redirectMock).toHaveBeenCalledTimes(1);
    expect(revalidatePathMock.mock.invocationCallOrder[0]).toBeLessThan(
      redirectMock.mock.invocationCallOrder[0],
    );
  }

  it("login", async () => {
    await loginAction({ error: null }, form({ email: "user@example.com", password: "correct-horse-1" }));
    expect(createSessionMock).toHaveBeenCalledWith("user-1");
    expectLayoutRevalidatedBeforeRedirect();
  });

  it("email verification", async () => {
    await verifyEmailAction(form({ token: "raw-token" }));
    expectLayoutRevalidatedBeforeRedirect();
  });

  it("password reset", async () => {
    await resetPasswordAction(
      { error: null },
      form({ token: "raw-token", password: "newpassword1", confirmPassword: "newpassword1" }),
    );
    expectLayoutRevalidatedBeforeRedirect();
  });

  it("logout", async () => {
    getSessionUserMock.mockResolvedValueOnce({ id: "user-1", email: "u@example.com" });
    await settle(() => runLogout("user-1"));
    expect(destroySessionMock).toHaveBeenCalledTimes(1);
    expectLayoutRevalidatedBeforeRedirect();
  });

  it("does not end the new account's session when an old tab logs out", async () => {
    getSessionUserMock.mockResolvedValueOnce({ id: "user-2", email: "u@example.com" });
    await settle(() => runLogout("user-1"));
    expect(destroySessionMock).not.toHaveBeenCalled();
    expect(redirectMock).toHaveBeenCalledWith("/me");
  });
});

describe("demo mode auth actions", () => {
  const originalEnv = process.env.DEMO_USER_EMAIL;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DEMO_USER_EMAIL = "demo@example.com";
    getSessionUserMock.mockResolvedValue(null);
    rateLimitMock.mockResolvedValue({ ok: true });
    findUserByEmailMock.mockResolvedValue({
      id: "demo-1",
      email: "demo@example.com",
      passwordHash: "hashed",
      emailVerifiedAt: new Date("2026-01-01T00:00:00.000Z"),
    });
  });

  afterEach(() => {
    if (originalEnv === undefined) delete process.env.DEMO_USER_EMAIL;
    else process.env.DEMO_USER_EMAIL = originalEnv;
  });

  it("silently skips password reset and verification resend for the demo email", async () => {
    const resetResult = await runRequestReset({ error: null }, form({ email: "DEMO@example.com" }));
    expect(resetResult).toEqual({
      error: null,
      notice: "如果该邮箱已注册，重置链接已发送。",
      devLink: null,
    });

    const verifyResult = await runResendVerify({ error: null }, form({ email: "demo@example.com" }));
    expect(verifyResult).toEqual({
      error: null,
      notice: "如果该邮箱有待验证的账号，验证邮件已重新发送。",
      devLink: null,
    });

    expect(findUserByEmailMock).not.toHaveBeenCalled();
    expect(issueAuthTokenMock).not.toHaveBeenCalled();
    expect(sendMailMock).not.toHaveBeenCalled();
  });

  it("creates a 1-day demo session and redirects in enterDemoAction", async () => {
    await settle(() => runEnterDemo("/memos"));
    expect(createSessionMock).toHaveBeenCalledWith("demo-1", { days: 1 });
    expect(revalidatePathMock).toHaveBeenCalledWith("/", "layout");
    expect(redirectMock).toHaveBeenCalledWith("/memos");
  });

  it("redirects enterDemoAction to /login when unconfigured and preserves existing sessions", async () => {
    delete process.env.DEMO_USER_EMAIL;
    await settle(() => runEnterDemo("/sites"));
    expect(redirectMock).toHaveBeenCalledWith("/login");
    expect(createSessionMock).not.toHaveBeenCalled();

    redirectMock.mockClear();
    getSessionUserMock.mockResolvedValueOnce({ id: "owner-1", email: "owner@example.com" });
    await settle(() => runEnterDemo("/ai/prompts"));
    expect(redirectMock).toHaveBeenCalledWith("/ai/prompts");
    expect(createSessionMock).not.toHaveBeenCalled();
  });
});
