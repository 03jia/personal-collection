/* 只预缓存公开资源；修改离线页或图标时同时递增版本。 */
const CACHE_PREFIX = "pc.pwa.public.";
const CACHE_NAME = `${CACHE_PREFIX}v1`;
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

  if (request.mode !== "navigate" || url.pathname === "/api" || url.pathname.startsWith("/api/")) return;
  // 网络响应只透传，私有 HTML、登录链接与账号内容永远不写入 Cache Storage。
  event.respondWith(fetch(request).catch(async () => {
    const cache = await caches.open(CACHE_NAME);
    return (await cache.match(OFFLINE_PAGE)) || Response.error();
  }));
});
