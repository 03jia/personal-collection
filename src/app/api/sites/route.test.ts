import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  quota: vi.fn(),
  findExisting: vi.fn(),
  preview: vi.fn(),
  PreviewError: class PreviewError extends Error {},
}));

vi.mock("@/server/auth/session", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/server/auth/rate-limit", () => ({
  consumeFetchQuota: mocks.quota,
  FETCH_QUOTA_MESSAGE: "请求过于频繁，请稍后再试",
}));
vi.mock("@/server/db/bookmarks", () => ({ findExistingUrls: mocks.findExisting }));
vi.mock("@/features/sites/preview", () => ({
  fetchSitePreview: mocks.preview,
  PreviewError: mocks.PreviewError,
}));

import { GET } from "./route";

const owner = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const path = "https://collection.example/api/sites";
const site = {
  url: "https://example.com/final",
  title: "Example",
  summary: null,
  siteName: null,
  faviconUrl: null,
  coverUrl: null,
};

function request(input: object) {
  return new Request(path, {
    headers: { "X-Collection-Query": encodeURIComponent(JSON.stringify({ expectedUserId: owner, ...input })) },
  });
}

describe("GET /api/sites", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("VERCEL", "");
    mocks.requireUser.mockResolvedValue({ id: owner });
    mocks.quota.mockResolvedValue(true);
    mocks.preview.mockResolvedValue(site);
    mocks.findExisting.mockResolvedValue([]);
  });

  afterEach(() => vi.unstubAllEnvs());

  it.each(["existing", "preview", "importMeta"])("blocks stale %s requests before lookup, fetch or quota", async op => {
    const response = await GET(request({ op, expectedUserId: other, url: site.url, urls: [site.url] }));
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ code: "UNAUTHENTICATED", message: expect.stringContaining("刷新") });
    expect(mocks.findExisting).not.toHaveBeenCalled();
    expect(mocks.preview).not.toHaveBeenCalled();
    expect(mocks.quota).not.toHaveBeenCalled();
  });

  it("requires authentication before accessing data or consuming quota", async () => {
    mocks.requireUser.mockRejectedValue(new Error("UNAUTHENTICATED"));
    const response = await GET(request({ op: "preview", url: "https://example.com/" }));

    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toContain("private, no-store");
    expect(await response.json()).toMatchObject({ ok: false, code: "UNAUTHENTICATED" });
    expect(mocks.preview).not.toHaveBeenCalled();
    expect(mocks.quota).not.toHaveBeenCalled();
  });

  it("scopes normalized duplicate checks to the authenticated account and site kind", async () => {
    mocks.findExisting.mockResolvedValue(["https://example.com/a"]);
    const response = await GET(request({
      op: "existing",
      userId: "other-user",
      kind: "skill",
      urls: ["https://www.example.com/a/?utm_source=x#top", "mailto:test@example.com"],
    }));

    expect(response.headers.get("cache-control")).toContain("private, no-store");
    expect(await response.json()).toEqual({ ok: true, existing: ["https://example.com/a"] });
    expect(mocks.findExisting).toHaveBeenCalledWith(owner, "site", ["https://example.com/a"]);
  });

  it("requires the input header and rejects excess or malformed URLs", async () => {
    const noHeader = await GET(new Request(`${path}?op=preview&url=https://example.com`));
    const invalid = await GET(request({ op: "preview", url: { href: "https://example.com" } }));
    const oversized = await GET(request({ op: "existing", urls: Array(5001).fill("x") }));
    const oversizedBatch = await GET(request({ op: "importMeta", urls: Array(26).fill("x") }));

    expect([noHeader, invalid, oversized, oversizedBatch].map((response) => response.status))
      .toEqual([400, 400, 400, 400]);
    expect(mocks.preview).not.toHaveBeenCalled();
    expect(mocks.findExisting).not.toHaveBeenCalled();
    expect(mocks.quota).not.toHaveBeenCalled();
  });

  it("uses the existing preview service and preserves curated failures", async () => {
    const response = await GET(request({ op: "preview", url: " https://example.com/ " }));
    expect(await response.json()).toEqual({ ok: true, preview: site });
    expect(mocks.preview).toHaveBeenCalledWith("https://example.com/");
    expect(mocks.quota).toHaveBeenCalledWith(owner);

    mocks.preview.mockRejectedValueOnce(new mocks.PreviewError("不能抓取本机或内网地址"));
    const failed = await GET(request({ op: "preview", url: "https://example.com/" }));
    expect(await failed.json()).toEqual({ ok: false, message: "不能抓取本机或内网地址" });

    mocks.preview.mockRejectedValueOnce(new Error("upstream raw error"));
    const unexpected = await GET(request({ op: "preview", url: "https://example.com/" }));
    expect(await unexpected.json()).toEqual({ ok: false, message: "抓取失败，请手动填写" });
  });

  it("charges a metadata batch before using one shared deadline and preserves requested URLs", async () => {
    const urls = ["https://example.com/ok", "https://example.com/failed"];
    mocks.preview.mockResolvedValueOnce(site).mockRejectedValueOnce(new Error("upstream raw error"));
    const response = await GET(request({ op: "importMeta", urls }));

    expect(mocks.quota).toHaveBeenCalledWith(owner, 2);
    expect(await response.json()).toEqual({
      ok: true,
      results: [{ ...site, url: urls[0], failed: false }, { url: urls[1], failed: true }],
    });
    expect(mocks.preview.mock.calls[0][1]).toEqual({ deadline: expect.any(Number) });
    expect(mocks.preview.mock.calls[0][1]).toEqual(mocks.preview.mock.calls[1][1]);

    mocks.quota.mockResolvedValueOnce(false);
    const rejected = await GET(request({ op: "importMeta", urls }));
    expect(await rejected.json()).toEqual({ ok: false, message: "请求过于频繁，请稍后再试" });
    expect(mocks.preview).toHaveBeenCalledTimes(2);
  });

  it("rejects removed local bookmark operations", async () => {
    const localSources = await GET(request({ op: "localSources" }));
    const localBookmarks = await GET(request({ op: "localBookmarks", id: "Chrome|Default" }));

    expect(localSources.status).toBe(400);
    expect(localBookmarks.status).toBe(400);
    expect(await localSources.json()).toEqual({ ok: false, message: "读取请求不正确" });
    expect(await localBookmarks.json()).toEqual({ ok: false, message: "读取请求不正确" });
  });

  it("blocks external preview and batch import metadata for demo accounts", async () => {
    mocks.requireUser.mockResolvedValue({
      id: other,
      email: "demo@example.com",
      isDemo: true,
    });

    const previewRes = await GET(request({ op: "preview", expectedUserId: other, url: "https://example.com/" }));
    expect(await previewRes.json()).toEqual({
      ok: false,
      message: "演示模式仅支持浏览，无法保存修改",
    });

    const importMetaRes = await GET(request({
      op: "importMeta",
      expectedUserId: other,
      urls: ["https://example.com/a", "https://example.com/b"],
    }));
    expect(await importMetaRes.json()).toEqual({
      ok: false,
      message: "演示模式仅支持浏览，无法保存修改",
    });

    expect(mocks.preview).not.toHaveBeenCalled();
    expect(mocks.quota).not.toHaveBeenCalled();
  });
});
