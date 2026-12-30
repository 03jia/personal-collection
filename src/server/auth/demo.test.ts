import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEMO_READONLY_ERROR,
  DEMO_READONLY_MESSAGE,
  DEMO_SESSION_DAYS,
  getDemoUserEmail,
  isDemoEmail,
  isDemoReadOnlyError,
} from "./demo";

const mocks = vi.hoisted(() => ({
  cookieGet: vi.fn(),
  cookieSet: vi.fn(),
  cookieDelete: vi.fn(),
  selectLimit: vi.fn(),
  insertValues: vi.fn(),
  deleteWhere: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: mocks.cookieGet,
    set: mocks.cookieSet,
    delete: mocks.cookieDelete,
  }),
}));

vi.mock("@/server/db/client", () => ({
  getDb: () => ({
    select: () => ({
      from: () => ({
        innerJoin: () => ({
          where: () => ({
            limit: mocks.selectLimit,
          }),
        }),
      }),
    }),
    insert: () => ({
      values: mocks.insertValues,
    }),
    delete: () => ({
      where: mocks.deleteWhere,
    }),
  }),
}));

import { createSession, getSessionUser, requireWritableUser } from "./session";

describe("demo auth helpers", () => {
  const originalEnv = process.env.DEMO_USER_EMAIL;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.DEMO_USER_EMAIL;
  });

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.DEMO_USER_EMAIL;
    } else {
      process.env.DEMO_USER_EMAIL = originalEnv;
    }
  });

  it("normalizes DEMO_USER_EMAIL and returns null when empty", () => {
    expect(getDemoUserEmail()).toBeNull();

    process.env.DEMO_USER_EMAIL = "   ";
    expect(getDemoUserEmail()).toBeNull();

    process.env.DEMO_USER_EMAIL = "  Demo@Example.COM ";
    expect(getDemoUserEmail()).toBe("demo@example.com");
  });

  it("matches demo email case-insensitively only when configured", () => {
    expect(isDemoEmail("demo@example.com")).toBe(false);

    process.env.DEMO_USER_EMAIL = "demo@example.com";
    expect(isDemoEmail("DEMO@example.com")).toBe(true);
    expect(isDemoEmail("  demo@example.com  ")).toBe(true);
    expect(isDemoEmail("other@example.com")).toBe(false);
    expect(isDemoEmail(null)).toBe(false);
    expect(isDemoEmail(undefined)).toBe(false);
  });

  it("identifies DEMO_READ_ONLY errors strictly", () => {
    expect(isDemoReadOnlyError(new Error(DEMO_READONLY_ERROR))).toBe(true);
    expect(isDemoReadOnlyError(new Error("OTHER"))).toBe(false);
    expect(isDemoReadOnlyError(DEMO_READONLY_ERROR)).toBe(false);
    expect(isDemoReadOnlyError(null)).toBe(false);
    expect(DEMO_READONLY_MESSAGE).toBe("演示模式仅支持浏览，无法保存修改");
  });

  it("marks session user isDemo and blocks requireWritableUser for demo account", async () => {
    process.env.DEMO_USER_EMAIL = "demo@example.com";
    mocks.cookieGet.mockReturnValue({ value: "valid-token" });

    mocks.selectLimit.mockResolvedValueOnce([{ id: "owner-1", email: "owner@example.com" }]);
    const normalUser = await requireWritableUser("owner-1");
    expect(normalUser).toEqual({ id: "owner-1", email: "owner@example.com", isDemo: false });

    mocks.selectLimit.mockResolvedValueOnce([{ id: "demo-1", email: "demo@example.com" }]);
    const demoSession = await getSessionUser();
    expect(demoSession).toEqual({ id: "demo-1", email: "demo@example.com", isDemo: true });

    mocks.selectLimit.mockResolvedValueOnce([{ id: "demo-1", email: "demo@example.com" }]);
    await expect(requireWritableUser("demo-1")).rejects.toThrow(DEMO_READONLY_ERROR);
  });

  it("rejects writes from stale pages and old clients with no owner", async () => {
    mocks.cookieGet.mockReturnValue({ value: "test-session" });
    for (const expected of ["other", "", undefined]) {
      mocks.selectLimit.mockResolvedValueOnce([{ id: "current", email: "current@example.com" }]);
      await expect(requireWritableUser(expected as string)).rejects.toThrow("ACCOUNT_CHANGED");
    }
  });

  it("supports custom session duration for demo sessions", async () => {
    const before = Date.now();
    await createSession("demo-1", { days: DEMO_SESSION_DAYS });

    expect(mocks.insertValues).toHaveBeenCalledTimes(1);
    const inserted = mocks.insertValues.mock.calls[0][0] as { userId: string; expiresAt: Date };
    expect(inserted.userId).toBe("demo-1");
    const ttlMs = inserted.expiresAt.getTime() - before;
    expect(ttlMs).toBeGreaterThanOrEqual(23 * 60 * 60 * 1000);
    expect(ttlMs).toBeLessThanOrEqual(25 * 60 * 60 * 1000);
  });
});
