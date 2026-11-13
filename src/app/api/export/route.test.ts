import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  exportCollection: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));
vi.mock("@/server/auth/session", () => ({ getSessionUser: mocks.getSessionUser }));
vi.mock("@/server/db/bookmarks", () => ({ exportCollection: mocks.exportCollection }));

import { GET } from "./route";

describe("GET /api/export", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSessionUser.mockResolvedValue({ id: "u1", email: "me@example.com" });
    mocks.exportCollection.mockResolvedValue({ folders: [], bookmarks: [] });
  });

  it("marks the HTML download as private and untrusted", async () => {
    const response = await GET(new Request("http://localhost/api/export?format=html"));
    const body = await response.text();

    expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("private, no-store, max-age=0");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("content-security-policy")).toContain("sandbox");
    expect(response.headers.get("content-disposition")).toContain("attachment");
    expect(body).toContain("<!DOCTYPE NETSCAPE-Bookmark-file-1>");
  });

  it("redirects unauthenticated visitors to /login", async () => {
    mocks.getSessionUser.mockResolvedValue(null);

    await expect(GET(new Request("http://localhost/api/export"))).rejects.toThrow(
      "REDIRECT:/login",
    );
    expect(mocks.exportCollection).not.toHaveBeenCalled();
  });
});
