/* 只预缓存公开资源；修改离线页或图标时同时递增版本。 */
const CACHE_PREFIX = "pc.pwa.public.";
const CACHE_NAME = `${CACHE_PREFIX}v2`;
const OFFLINE_PAGE = "/offline.html";
const PUBLIC_ASSETS = [
  OFFLINE_PAGE,
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/maskable-512.png",
  "/icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(PUBLIC_ASSETS)));
  // 更新等待旧页面关闭，不打断正在输入的内容。
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin ||
      request.headers.has("RSC") || request.headers.has("Next-Action") ||
      url.searchParams.has("_rsc")) return;

  if (!url.search && PUBLIC_ASSETS.includes(url.pathname)) {
    event.respondWith(caches.open(CACHE_NAME).then(async (cache) =>
      (await cache.match(url.pathname)) || fetch(request)));
    return;
  }

  if (!url.search && url.pathname.startsWith("/_next/static/")) {
    event.respondWith(staticAsset(request));
    return;
  }

  if (request.mode !== "navigate" || url.pathname === "/api" || url.pathname.startsWith("/api/")) return;
  event.respondWith(navigate(request));
});

async function staticAsset(request) {
  const cache = await caches.open(CACHE_NAME).catch(() => null);
  const hit = await cache?.match(request).catch(() => undefined);
  if (hit) return hit;

  const response = await fetch(request);
  // 重定向、HTML 和 RSC 即便返回 200 也不是可复用的构建产物。
  const type = response.headers.get("content-type") || "";
  if (cache && response.ok && response.status === 200 && response.type === "basic" &&
      !response.redirected && !/text\/html|application\/xhtml\+xml|text\/x-component/i.test(type) &&
      !/private|no-store/i.test(response.headers.get("cache-control") || "")) {
    try {
      await cache.put(request, response.clone());
    } catch {
      // 存储空间不足时仍可使用网络响应。
    }
  }
  return response;
}

async function navigate(request) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    return await fetch(request, { signal: controller.signal });
  } catch {
    try {
      const cache = await caches.open(CACHE_NAME);
      return (await cache.match(OFFLINE_PAGE)) || Response.error();
    } catch {
      return Response.error();
    }
  } finally {
    clearTimeout(timer);
  }
}
