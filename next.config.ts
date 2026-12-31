import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

const CSP = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  // 开发模式下 Next 的 HMR 运行时需要 eval 与 websocket。
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' https: http: data:",
  "font-src 'self' data:",
  `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
].join("; ");

const securityHeaders = [
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
  { key: "Content-Security-Policy", value: CSP },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

if (!isDev) {
  securityHeaders.push({
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains",
  });
}

const nextConfig: NextConfig = {
  serverExternalPackages: ["pg", "undici"],
  // 证书路径通过连接串交给 pg，构建时无法从文件读取调用推断。
  outputFileTracingIncludes: { "/*": ["./src/server/db/certs/prod-ca-2021.crt"] },
  experimental: {
    // 回访 30 秒内复用路由缓存里的页面，不再请求 RSC；从第一次使用起算，不顺延。
    // 调用 revalidatePath 或改动 cookie 的 Action 会清空整个路由缓存（写后新鲜度、切换账号）。
    // 侧栏 prefetch={true} 的分类页沿用 Next 默认的 static 300 秒。见 docs/architecture.md §7。
    staleTimes: { dynamic: 30 },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Next 15 的压缩中间件按字符串识别 MIME。路由默认追加的数组形式会跳过 JSON 压缩。
      { source: "/api/collection", headers: [{ key: "Content-Type", value: "application/json" }] },
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          {
            key: "Content-Security-Policy",
            value: "default-src 'self'; script-src 'self'; object-src 'none'; frame-ancestors 'none'",
          },
        ],
      },
      {
        // 导出文件按下载处理：沙箱 CSP 覆盖全站策略，且不进入共享缓存。
        source: "/api/export",
        headers: [
          {
            key: "Content-Security-Policy",
            value: "default-src 'none'; sandbox; base-uri 'none'; form-action 'none'",
          },
          { key: "Cache-Control", value: "private, no-store, max-age=0" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
    ];
  },
};

export default nextConfig;
