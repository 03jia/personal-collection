import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  exportCollection: vi.fn(),
  exportMemos: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));
vi.mock("@/server/auth/session", () => ({ getSessionUser: mocks.getSessionUser }));
vi.mock("@/server/db/bookmarks", () => ({ exportCollection: mocks.exportCollection }));
vi.mock("@/server/db/memos", () => ({ exportMemos: mocks.exportMemos }));

import { GET } from "./route";

describe("GET /api/export", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSessionUser.mockResolvedValue({ id: "u1", email: "me@example.com" });
    mocks.exportCollection.mockResolvedValue({ folders: [], bookmarks: [] });
    mocks.exportMemos.mockResolvedValue([
      { id: "memo-1", userId: "u1", body: "周一交水费", sourceUrl: "https://memo.example/info", tags: ["待办"], status: "inbox", doneAt: null, pinnedAt: null, createdAt: "2026-11-28T01:00:00.000Z", updatedAt: "2026-11-28T01:00:00.000Z" },
      { id: "memo-2", userId: "u1", body: "处理完了", sourceUrl: null, tags: [], status: "done", doneAt: "2026-11-28T02:00:00.000Z", pinnedAt: null, createdAt: "2026-11-28T01:00:00.000Z", updatedAt: "2026-11-28T02:00:00.000Z" },
    ]);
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
    expect(body).not.toContain("memos");
    expect(body).not.toContain("周一交水费");
    expect(body).not.toContain("memo.example");
    expect(mocks.exportMemos).not.toHaveBeenCalled();
  });

  it("exports the current user's complete memos in version 2 JSON", async () => {
    const response = await GET(new Request("http://localhost/api/export?userId=another-user"));
    const data = await response.json();
    expect(data.version).toBe(2);
    expect(data.memos).toHaveLength(2);
    expect(data.memos.map((memo: { status: string }) => memo.status)).toEqual(["inbox", "done"]);
    expect(Object.keys(data.memos[0])).toEqual(["id", "body", "sourceUrl", "tags", "status", "doneAt", "pinnedAt", "createdAt", "updatedAt"]);
    expect(JSON.stringify(data)).not.toContain("userId");
    expect(mocks.exportMemos).toHaveBeenCalledWith("u1");
    expect(mocks.exportCollection).toHaveBeenCalledWith("u1");
    expect(response.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("private, no-store, max-age=0");
  });

  it("redirects unauthenticated visitors to /login", async () => {
    mocks.getSessionUser.mockResolvedValue(null);

    await expect(GET(new Request("http://localhost/api/export"))).rejects.toThrow(
      "REDIRECT:/login",
    );
    expect(mocks.exportCollection).not.toHaveBeenCalled();
    expect(mocks.exportMemos).not.toHaveBeenCalled();
  });

  it("forbids demo accounts from exporting backups", async () => {
    mocks.getSessionUser.mockResolvedValue({
      id: "demo-1",
      email: "demo@example.com",
      isDemo: true,
    });

    const response = await GET(new Request("http://localhost/api/export"));
    expect(response.status).toBe(403);
    expect(response.headers.get("cache-control")).toBe("private, no-store, max-age=0");
    await expect(response.json()).resolves.toEqual({
      error: "演示模式仅支持浏览，无法保存修改",
    });
    expect(mocks.exportCollection).not.toHaveBeenCalled();
    expect(mocks.exportMemos).not.toHaveBeenCalled();
  });
});
