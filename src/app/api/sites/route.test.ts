import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  quota: vi.fn(),
  findExisting: vi.fn(),
  preview: vi.fn(),
  sources: vi.fn(),
  localFile: vi.fn(),
  PreviewError: class PreviewError extends Error {},
  LocalBookmarkError: class LocalBookmarkError extends Error {},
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
vi.mock("@/features/sites/local-bookmarks", () => ({
  listLocalBookmarkSources: mocks.sources,
  readLocalBookmarks: mocks.localFile,
  LocalBookmarkError: mocks.LocalBookmarkError,
}));

import { GET } from "./route";

const path = "https://collection.example/api/sites";
const site = {
  url: "https://example.com/final",
  title: "Example",
  summary: null,
  siteName: null,
  faviconUrl: null,
  coverUrl: null,
};

function request(input: unknown) {
  return new Request(path, {
    headers: { "X-Collection-Query": encodeURIComponent(JSON.stringify(input)) },
  });
}

describe("GET /api/sites", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("VERCEL", "");
    mocks.requireUser.mockResolvedValue({ id: "user-1" });
    mocks.quota.mockResolvedValue(true);
    mocks.preview.mockResolvedValue(site);
    mocks.findExisting.mockResolvedValue([]);
  });

  afterEach(() => vi.unstubAllEnvs());

  it("requires authentication before accessing data or consuming quota", async () => {
    mocks.requireUser.mockRejectedValue(new Error("UNAUTHENTICATED"));
    const response = await GET(request({ op: "localBookmarks", id: "Chrome|Default" }));

    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toContain("private, no-store");
    expect(await response.json()).toMatchObject({ ok: false, code: "UNAUTHENTICATED" });
    expect(mocks.localFile).not.toHaveBeenCalled();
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
    expect(mocks.findExisting).toHaveBeenCalledWith("user-1", "site", ["https://example.com/a"]);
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
    expect(mocks.quota).toHaveBeenCalledWith("user-1");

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

    expect(mocks.quota).toHaveBeenCalledWith("user-1", 2);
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

  it("preserves Vercel blocking and displays safe local-file messages on other hosts", async () => {
    const id = "Chrome|Default";
    vi.stubEnv("VERCEL", "1");
    const hostedSources = await GET(request({ op: "localSources" }));
    expect(await hostedSources.json()).toEqual({ ok: true, sources: [] });
    const hostedFile = await GET(request({ op: "localBookmarks", id }));
    expect(await hostedFile.json()).toEqual({ ok: false, message: "本机书签读取仅在本地开发环境可用" });
    expect(mocks.sources).not.toHaveBeenCalled();
    expect(mocks.localFile).not.toHaveBeenCalled();

    vi.stubEnv("VERCEL", "");
    mocks.sources.mockReturnValue([{ id, browser: "Chrome", profile: "Default" }]);
    mocks.localFile.mockReturnValueOnce("{}");
    const localSources = await GET(request({ op: "localSources" }));
    expect(await localSources.json()).toEqual({ ok: true, sources: [{ id, browser: "Chrome", profile: "Default" }] });
    const localFile = await GET(request({ op: "localBookmarks", id }));
    expect(await localFile.json()).toEqual({ ok: true, name: "Chrome · Default · Bookmarks", text: "{}" });
    expect(mocks.localFile).toHaveBeenCalledWith(id);

    mocks.localFile.mockImplementationOnce(() => { throw new mocks.LocalBookmarkError("没有找到这个浏览器的书签文件"); });
    expect(await (await GET(request({ op: "localBookmarks", id }))).json())
      .toEqual({ ok: false, message: "没有找到这个浏览器的书签文件" });
    mocks.localFile.mockImplementationOnce(() => { throw new Error("ENOENT: private local path"); });
    expect(await (await GET(request({ op: "localBookmarks", id }))).json())
      .toEqual({ ok: false, message: "读取本机书签失败，请改用导出的 HTML 文件" });
  });

  it("blocks external preview, batch import metadata, and local bookmark reads for demo accounts", async () => {
    mocks.requireUser.mockResolvedValue({
      id: "demo-1",
      email: "demo@example.com",
      isDemo: true,
    });

    const previewRes = await GET(request({ op: "preview", url: "https://example.com/" }));
    expect(await previewRes.json()).toEqual({
      ok: false,
      message: "演示模式仅支持浏览，无法保存修改",
    });

    const importMetaRes = await GET(request({
      op: "importMeta",
      urls: ["https://example.com/a", "https://example.com/b"],
    }));
    expect(await importMetaRes.json()).toEqual({
      ok: false,
      message: "演示模式仅支持浏览，无法保存修改",
    });

    const localSourcesRes = await GET(request({ op: "localSources" }));
    expect(await localSourcesRes.json()).toEqual({ ok: true, sources: [] });

    const localBookmarksRes = await GET(request({ op: "localBookmarks", id: "Chrome|Default" }));
    expect(await localBookmarksRes.json()).toEqual({
      ok: false,
      message: "演示模式仅支持浏览，无法保存修改",
    });

    expect(mocks.preview).not.toHaveBeenCalled();
    expect(mocks.quota).not.toHaveBeenCalled();
    expect(mocks.sources).not.toHaveBeenCalled();
    expect(mocks.localFile).not.toHaveBeenCalled();
  });
});
