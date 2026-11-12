import { beforeEach, describe, expect, it, vi } from "vitest";

const { redirectMock } = vi.hoisted(() => ({ redirectMock: vi.fn() }));

vi.mock("next/navigation", () => ({ redirect: redirectMock }));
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
  verifyPassword: vi.fn(() => true),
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
  beforeEach(() => redirectMock.mockClear());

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
