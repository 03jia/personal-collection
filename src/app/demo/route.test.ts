import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_SESSION_DAYS } from "@/server/auth/demo";

const mocks = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  createSession: vi.fn(),
  findUserByEmail: vi.fn(),
  clientIp: vi.fn(async () => "127.0.0.1"),
  consumeRateLimit: vi.fn(),
}));

vi.mock("@/server/auth/session", () => ({
  getSessionUser: mocks.getSessionUser,
  createSession: mocks.createSession,
}));
vi.mock("@/server/db/users", () => ({
  findUserByEmail: mocks.findUserByEmail,
}));
vi.mock("@/server/auth/rate-limit", () => ({
  clientIp: mocks.clientIp,
  consumeRateLimit: mocks.consumeRateLimit,
  rateLimitMessage: (seconds: number) =>
    `尝试过于频繁，请 ${Math.max(1, Math.ceil(seconds / 60))} 分钟后再试`,
}));

import { GET } from "./route";

describe("GET /demo", () => {
  const originalEnv = process.env.DEMO_USER_EMAIL;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DEMO_USER_EMAIL = "demo@example.com";
    mocks.getSessionUser.mockResolvedValue(null);
    mocks.consumeRateLimit.mockResolvedValue({ ok: true });
    mocks.findUserByEmail.mockResolvedValue({
      id: "demo-user-id",
      email: "demo@example.com",
      passwordHash: "hash",
      emailVerifiedAt: new Date("2026-01-01T00:00:00.000Z"),
    });
    mocks.createSession.mockResolvedValue(undefined);
  });

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.DEMO_USER_EMAIL;
    } else {
      process.env.DEMO_USER_EMAIL = originalEnv;
    }
  });

  it("redirects to /login when DEMO_USER_EMAIL is not configured", async () => {
    delete process.env.DEMO_USER_EMAIL;

    const response = await GET(new Request("https://desk.example/demo"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://desk.example/login");
    expect(response.headers.get("cache-control")).toBe("private, no-store, max-age=0");
    expect(mocks.createSession).not.toHaveBeenCalled();
    expect(mocks.findUserByEmail).not.toHaveBeenCalled();
  });

  it("preserves an existing authenticated session without creating a demo session", async () => {
    mocks.getSessionUser.mockResolvedValue({
      id: "owner-1",
      email: "owner@example.com",
      isDemo: false,
    });

    const response = await GET(new Request("https://desk.example/demo?next=/memos"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://desk.example/memos");
    expect(mocks.createSession).not.toHaveBeenCalled();
    expect(mocks.consumeRateLimit).not.toHaveBeenCalled();
    expect(mocks.findUserByEmail).not.toHaveBeenCalled();
  });

  it("issues a 1-day demo session for unauthenticated visitors and redirects to /sites", async () => {
    const response = await GET(new Request("https://desk.example/demo"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://desk.example/sites");
    expect(response.headers.get("cache-control")).toBe("private, no-store, max-age=0");
    expect(mocks.findUserByEmail).toHaveBeenCalledWith("demo@example.com");
    expect(mocks.createSession).toHaveBeenCalledWith("demo-user-id", { days: DEMO_SESSION_DAYS });
  });

  it("validates ?next= safely and rejects open redirects", async () => {
    const safeResponse = await GET(
      new Request("https://desk.example/demo?next=%2Fai%2Fprompts%3Ftag%3D%E5%86%99%E4%BD%9C"),
    );
    expect(safeResponse.headers.get("location")).toBe(
      "https://desk.example/ai/prompts?tag=%E5%86%99%E4%BD%9C",
    );

    const unsafeResponse = await GET(
      new Request("https://desk.example/demo?next=//evil.example/phish"),
    );
    expect(unsafeResponse.headers.get("location")).toBe("https://desk.example/sites");
  });

  it("redirects to /login when the demo user is missing or unverified", async () => {
    mocks.findUserByEmail.mockResolvedValueOnce(null);
    const missing = await GET(new Request("https://desk.example/demo"));
    expect(missing.headers.get("location")).toBe("https://desk.example/login");

    mocks.findUserByEmail.mockResolvedValueOnce({
      id: "demo-user-id",
      email: "demo@example.com",
      passwordHash: "hash",
      emailVerifiedAt: null,
    });
    const unverified = await GET(new Request("https://desk.example/demo"));
    expect(unverified.headers.get("location")).toBe("https://desk.example/login");
    expect(mocks.createSession).not.toHaveBeenCalled();
  });

  it("returns 429 when rate limited", async () => {
    mocks.consumeRateLimit.mockResolvedValueOnce({ ok: false, retryAfterSeconds: 120 });

    const response = await GET(new Request("https://desk.example/demo"));
    expect(response.status).toBe(429);
    expect(response.headers.get("cache-control")).toBe("private, no-store, max-age=0");
    expect(mocks.createSession).not.toHaveBeenCalled();
  });
});
