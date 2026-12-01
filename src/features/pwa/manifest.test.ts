// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import manifest from "@/app/manifest";
import nextConfig from "../../../next.config";

describe("PWA metadata", () => {
  it("uses a stable identity and opens memos inside a standalone app", () => {
    expect(manifest()).toMatchObject({
      id: "/",
      name: "个人收藏夹",
      short_name: "随记",
      start_url: "/memos",
      scope: "/",
      display: "standalone",
      lang: "zh-CN",
    });
  });

  it("ships actual PNGs with the advertised sizes and a separate maskable icon", () => {
    const icons = manifest().icons!;
    expect(icons).toEqual(expect.arrayContaining([
      expect.objectContaining({ sizes: "192x192", purpose: "any" }),
      expect.objectContaining({ sizes: "512x512", purpose: "any" }),
      expect.objectContaining({ sizes: "512x512", purpose: "maskable" }),
    ]));
    for (const icon of icons) {
      const data = readFileSync(new URL(`../../../public${icon.src}`, import.meta.url));
      expect(data.subarray(1, 4).toString()).toBe("PNG");
      expect(`${data.readUInt32BE(16)}x${data.readUInt32BE(20)}`).toBe(icon.sizes);
    }
    const apple = readFileSync(new URL("../../../public/icons/apple-touch-icon.png", import.meta.url));
    expect([apple.readUInt32BE(16), apple.readUInt32BE(20)]).toEqual([180, 180]);
  });

  it("prevents stale worker scripts while preserving the existing global headers", async () => {
    const headers = await nextConfig.headers!();
    expect(headers.find((entry) => entry.source === "/sw.js")?.headers).toEqual(
      expect.arrayContaining([
        { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
      ]),
    );
    expect(headers.find((entry) => entry.source === "/:path*")?.headers).toContainEqual({
      key: "X-Content-Type-Options", value: "nosniff",
    });
  });

  it("keeps manifest and Apple metadata in the initial head for ordinary browsers", () => {
    expect(nextConfig.htmlLimitedBots?.test("Mozilla/5.0 Chrome/143.0 Safari/537.36")).toBe(true);
    expect(nextConfig.htmlLimitedBots?.test("Mozilla/5.0 Version/26.0 Mobile Safari/605.1.15")).toBe(true);
  });
});
