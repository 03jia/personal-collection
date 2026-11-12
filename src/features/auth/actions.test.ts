import { beforeEach, describe, expect, it, vi } from "vitest";

const { redirectMock, rateLimitMock, verifyPasswordMock } = vi.hoisted(() => ({
  redirectMock: vi.fn(),
  rateLimitMock: vi.fn(),
  verifyPasswordMock: vi.fn(() => true),
}));

vi.mock("next/navigation", () => ({ redirect: redirectMock }));
vi.mock("@/server/auth/rate-limit", () => ({
  clientIp: vi.fn(async () => "127.0.0.1"),
  consumeRateLimit: rateLimitMock,
  rateLimitMessage: (seconds: number) =>
    `尝试过于频繁，请 ${Math.max(1, Math.ceil(seconds / 60))} 分钟后再试`,
  resetRateLimit: vi.fn(async () => {}),
  consumeFetchQuota: vi.fn(async () => true),
  FETCH_QUOTA_MESSAGE: "请求过于频繁，请稍后再试",
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/db/client", () => ({
  getDb: () => ({
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => [{ id: "user-1", passwordHash: "hash" }],
        }),
      }),
    }),
  }),
}));
vi.mock("@/server/auth/password", () => ({
  hashPassword: vi.fn(),
  verifyPassword: verifyPasswordMock,
}));
vi.mock("@/server/auth/session", () => ({
  createSession: vi.fn(async () => {}),
  destroySession: vi.fn(async () => {}),
  getSessionUser: vi.fn(async () => null),
}));

import { loginAction } from "./actions";

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

describe("loginAction", () => {
  beforeEach(() => {
    redirectMock.mockClear();
    verifyPasswordMock.mockClear();
    rateLimitMock.mockReset();
    rateLimitMock.mockResolvedValue({ ok: true });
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

  it("falls back to the root for an external next path", async () => {
    await loginAction(
      { error: null },
      form({ email: "user@example.com", password: "secret", next: "//evil.example" }),
    );

    expect(redirectMock).toHaveBeenCalledWith("/");
  });
});
