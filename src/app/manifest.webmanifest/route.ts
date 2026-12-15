import type { MetadataRoute } from "next";

// 使用普通路由，避免 Next 在流式 metadata 中再次插入根布局已有的 manifest 链接。
export const dynamic = "force-static";

export function GET() {
  const manifest: MetadataRoute.Manifest = {
    id: "/",
    name: "个人收藏夹",
    short_name: "随记",
    description: "收藏网站与 Skills，随手记录笔记和待办。",
    lang: "zh-CN",
    start_url: "/memos",
    scope: "/",
    display: "standalone",
    background_color: "#f2ede5",
    theme_color: "#f2ede5",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
  return Response.json(manifest, {
    headers: { "Content-Type": "application/manifest+json" },
  });
}
