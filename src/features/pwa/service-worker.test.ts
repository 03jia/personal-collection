// @vitest-environment node
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const ORIGIN = "https://collection.example";
const ASSETS = [
  "/offline.html", "/icons/icon-192.png", "/icons/icon-512.png",
  "/icons/maskable-512.png", "/icons/apple-touch-icon.png",
];
type Listener = (event: Record<string, unknown>) => void;
let listeners: Record<string, Listener>;
const cache = { addAll: vi.fn(), match: vi.fn() };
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
    listeners = {};
    caches.open.mockResolvedValue(cache);
    caches.keys.mockResolvedValue([]);
    fetcher.mockResolvedValue(new Response("network"));
    runInNewContext(readFileSync(new URL("../../../public/sw.js", import.meta.url), "utf8"), {
      self: {
        location: { origin: ORIGIN }, clients: { claim }, skipWaiting,
        addEventListener: (type: string, listener: Listener) => { listeners[type] = listener; },
      },
      caches, fetch: fetcher, URL, Request, Response,
    });
  });

  it("precaches only public assets, without forcing a waiting update", async () => {
    await lifetime("install");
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
  });

  it.each(["/memos", "/sites", "/skills", "/login?next=/memos", "/reset?token=synthetic"])("returns only the generic offline page for failed document navigation: %s", async (path) => {
    const offline = new Response("公开离线提示");
    cache.match.mockResolvedValue(offline);
    fetcher.mockRejectedValue(new TypeError("offline"));
    const respond = request(path);
    expect(await respond.mock.calls[0][0]).toBe(offline);
    expect(cache.match).toHaveBeenCalledWith("/offline.html");
    expect(cache.addAll).not.toHaveBeenCalled();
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
  });

  it("serves an allowlisted icon from its own cache only", async () => {
    const icon = new Response("icon");
    cache.match.mockResolvedValue(icon);
    expect(await request("/icons/icon-192.png", { mode: "cors" }).mock.calls[0][0]).toBe(icon);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
