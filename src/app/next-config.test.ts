// @vitest-environment node
import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";

describe("client router cache", () => {
  it("reuses visited dynamic pages for 30 seconds", () => {
    // 写后新鲜度与跨账号隔离依赖 Action 的 revalidatePath 清空路由缓存，见 docs/architecture.md §7。
    expect(nextConfig.experimental?.staleTimes).toEqual({ dynamic: 30 });
  });
});
