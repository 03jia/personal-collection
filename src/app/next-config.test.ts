// @vitest-environment node
import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";

describe("client router cache", () => {
  it("reuses visited dynamic pages for 30 seconds", () => {
    // 写后新鲜度与跨账号隔离依赖 Action 的 revalidatePath 清空路由缓存，见 docs/architecture.md §7。
    expect(nextConfig.experimental?.staleTimes).toEqual({ dynamic: 30 });
  });
});

it("declares the collection JSON MIME type before the Next compression middleware runs", async () => {
  const headers = await nextConfig.headers!();
  expect(headers.find(rule => rule.source === "/api/collection")?.headers).toContainEqual({
    key: "Content-Type", value: "application/json",
  });
});

it("opts the entire private library out of indexing, including non-HTML responses", async () => {
  const headers = await nextConfig.headers!();
  expect(headers.find(rule => rule.source === "/:path*")?.headers).toContainEqual({
    key: "X-Robots-Tag", value: "noindex, nofollow",
  });
});
