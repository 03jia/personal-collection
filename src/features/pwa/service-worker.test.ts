// @vitest-environment node
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ORIGIN = "https://collection.example";
const ASSETS = [
  "/offline.html", "/icons/icon-192.png", "/icons/icon-512.png",
  "/icons/maskable-512.png", "/icons/apple-touch-icon.png",
];
type Listener = (event: Record<string, unknown>) => void;
let listeners: Record<string, Listener>;
const cache = { addAll: vi.fn(), match: vi.fn(), put: vi.fn() };
const caches = { open: vi.fn(), keys: vi.fn(), delete: vi.fn() };
const fetcher = vi.fn();
const claim = vi.fn();
const skipWaiting = vi.fn();

async function lifetime(type: string) {
  let work: Promise<unknown> | undefined;
  listeners[type]({ waitUntil: (value: Promise<unknown>) => { work = value; } });
  await work;
}

function request(path: string, options: { mode?: string; method?: string; headers?: Record<string, string> } = {}) {
  const respondWith = vi.fn();
  listeners.fetch({
    request: {
      url: new URL(path, ORIGIN).href, method: options.method ?? "GET",
      mode: options.mode ?? "navigate", headers: new Headers(options.headers),
    },
    respondWith,
  });
  return respondWith;
}

describe("public-only Service Worker", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    cache.match.mockResolvedValue(undefined);
    listeners = {};
    caches.open.mockResolvedValue(cache);
    caches.keys.mockResolvedValue([]);
    fetcher.mockResolvedValue(new Response("network"));
    runInNewContext(readFileSync(new URL("../../../public/sw.js", import.meta.url), "utf8"), {
      self: {
        location: { origin: ORIGIN }, clients: { claim }, skipWaiting,
        addEventListener: (type: string, listener: Listener) => { listeners[type] = listener; },
      },
      caches, fetch: fetcher, URL, Request, Response, AbortController, setTimeout, clearTimeout,
    });
  });

  afterEach(() => { vi.useRealTimers(); });

  it("precaches only public assets, without forcing a waiting update", async () => {
    await lifetime("install");
    expect(caches.open).toHaveBeenCalledWith("pc.pwa.public.v2");
    expect(cache.addAll).toHaveBeenCalledWith(ASSETS);
    expect(skipWaiting).not.toHaveBeenCalled();
  });

  it("deletes only its own older caches and claims clients without a reload", async () => {
    await lifetime("install");
    const current = caches.open.mock.calls[0][0];
    caches.keys.mockResolvedValue([current, "pc.pwa.public.old", "another-app", "pc.memos.outbox.v1"]);
    await lifetime("activate");
    expect(caches.delete.mock.calls).toEqual([["pc.pwa.public.old"]]);
    expect(claim).toHaveBeenCalledTimes(1);
    expect(Object.keys(listeners).sort()).toEqual(["activate", "fetch", "install"]);
  });

  it("uses the network for private pages and never stores their responses", async () => {
    const respond = request("/memos?tag=private");
    expect(await respond.mock.calls[0][0]).toBeInstanceOf(Response);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(caches.open).not.toHaveBeenCalled();
    expect(cache.addAll).not.toHaveBeenCalled();
    expect(cache.put).not.toHaveBeenCalled();
  });

  it.each(["/memos", "/sites", "/skills", "/login?next=/memos", "/reset?token=synthetic"])("returns only the generic offline page for failed document navigation: %s", async (path) => {
    const offline = new Response("公开离线提示");
    cache.match.mockResolvedValue(offline);
    fetcher.mockRejectedValue(new TypeError("offline"));
    const respond = request(path);
    expect(await respond.mock.calls[0][0]).toBe(offline);
    expect(cache.match).toHaveBeenCalledWith("/offline.html");
    expect(cache.addAll).not.toHaveBeenCalled();
    expect(cache.put).not.toHaveBeenCalled();
  });

  it("preserves server errors and recovers to network content on the next navigation", async () => {
    fetcher.mockResolvedValueOnce(new Response("server error", { status: 503 }));
    expect((await request("/memos").mock.calls[0][0]).status).toBe(503);
    const response = await request("/memos").mock.calls[0][0];
    expect(await response.text()).toBe("network");
    expect(cache.match).not.toHaveBeenCalled();
  });

  it("fails closed when the offline resource is unavailable", async () => {
    fetcher.mockRejectedValue(new TypeError("offline"));
    cache.match.mockResolvedValue(undefined);
    expect((await request("/memos").mock.calls[0][0]).type).toBe("error");
  });

  it.each([
    ["/_next/static/app.js?v=1", { mode: "cors" }],
    ["/_next/static/app.js?_rsc=1", {}],
    ["/_next/static/app.js", { headers: { RSC: "1" } }],
    ["/_next/static/app.js", { headers: { "Next-Action": "synthetic" } }],
    ["/_next/static/app.js", { method: "POST" }],
    ["https://external.example/_next/static/app.js", {}],
    ["/api/export?format=json", {}], ["/api", {}],
    ["/memos", { method: "POST" }],
    ["/memos", { headers: { "Next-Action": "synthetic" } }],
    ["/memos", { headers: { RSC: "1" } }],
    ["/memos?_rsc=test", {}],
    ["/sites", { mode: "cors" }],
    ["/manifest.webmanifest", { mode: "cors" }],
    ["https://external.example/icon.png", {}],
    ["/icons/icon-192.png?other=1", { mode: "cors" }],
  ])("does not intercept actions, APIs, RSC or unrelated requests: %s %j", (path, options) => {
    expect(request(path, options)).not.toHaveBeenCalled();
    expect(cache.addAll).not.toHaveBeenCalled();
    expect(cache.put).not.toHaveBeenCalled();
  });

  it("serves an allowlisted icon from its own cache only", async () => {
    const icon = new Response("icon");
    cache.match.mockResolvedValue(icon);
    expect(await request("/icons/icon-192.png", { mode: "cors" }).mock.calls[0][0]).toBe(icon);
    expect(fetcher).not.toHaveBeenCalled();
  });

  const path = "/_next/static/chunks/app.js";
  function asset(status = 200, type = "basic", headers = {}) {
    return Object.defineProperty(new Response("chunk", { status, headers }), "type", { value: type });
  }

  it("caches a clone on a static miss and serves it without a second fetch", async () => {
    const response = asset();
    fetcher.mockResolvedValue(response);
    expect(await request(path, { mode: "cors" }).mock.calls[0][0]).toBe(response);
    expect(cache.put).toHaveBeenCalledTimes(1);
    const [key, copy] = cache.put.mock.calls[0];
    expect(key.url).toBe(ORIGIN + path);
    expect(copy).not.toBe(response);
    cache.match.mockResolvedValue(copy);
    expect(await request(path, { mode: "cors" }).mock.calls[0][0]).toBe(copy);
    expect(cache.match).toHaveBeenLastCalledWith(key);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it.each([
    asset(206), asset(404), asset(200, "cors"),
    asset(200, "basic", { "Content-Type": "text/html; charset=utf-8" }),
    asset(200, "basic", { "Content-Type": "text/x-component" }),
    asset(200, "basic", { "Cache-Control": "private, no-store" }),
    Object.defineProperty(asset(), "redirected", { value: true }),
  ])("never stores an unsuitable static response %#", async (response) => {
    fetcher.mockResolvedValue(response);
    expect(await request(path).mock.calls[0][0]).toBe(response);
    expect(cache.put).not.toHaveBeenCalled();
  });

  it("returns the network asset even when cache storage is full", async () => {
    const response = asset();
    fetcher.mockResolvedValue(response);
    cache.put.mockRejectedValue(new Error("quota"));
    expect(await request(path).mock.calls[0][0]).toBe(response);
    expect(cache.put).toHaveBeenCalledOnce();
  });

  it("aborts stalled navigations after 12 seconds without storing HTML", async () => {
    const offline = new Response("offline");
    cache.match.mockResolvedValue(offline);
    fetcher.mockImplementationOnce((_, { signal }) => new Promise((_, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason));
    }));
    const result = request("/me").mock.calls[0][0];
    const { signal } = fetcher.mock.calls[0][1];
    await vi.advanceTimersByTimeAsync(11_999);
    expect(signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(signal.aborted).toBe(true);
    expect(await result).toBe(offline);
    expect(cache.match).toHaveBeenCalledWith("/offline.html");
    expect(cache.put).not.toHaveBeenCalled();
  });

  it("clears the navigation timer on success and fails closed if storage is disabled", async () => {
    await request("/me").mock.calls[0][0];
    expect(vi.getTimerCount()).toBe(0);
    fetcher.mockRejectedValue(new Error("offline"));
    caches.open.mockRejectedValue(new Error("disabled"));
    expect((await request("/me").mock.calls[0][0]).type).toBe("error");
    expect(vi.getTimerCount()).toBe(0);
  });
});
