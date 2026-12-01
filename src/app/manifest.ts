import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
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
}
