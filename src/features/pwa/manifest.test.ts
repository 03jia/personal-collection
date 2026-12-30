// @vitest-environment node
import { readFileSync } from "node:fs";
import { attribute, elements, parseHtml } from "@/server/html";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import RootLayout, { metadata } from "@/app/layout";
import { describe, expect, it, vi } from "vitest";
import { GET } from "@/app/manifest.webmanifest/route";
import nextConfig from "../../../next.config";

vi.mock("@/app/globals.css", () => ({}));

describe("PWA metadata", () => {
  it("uses a stable identity and opens memos inside a standalone app", async () => {
    const response = GET();
    expect(response.headers.get("Content-Type")).toBe("application/manifest+json");
    expect(await response.json()).toMatchObject({
      id: "/",
      name: "个人收藏夹",
      short_name: "随记",
      start_url: "/memos",
      scope: "/",
      display: "standalone",
      lang: "zh-CN",
    });
  });

  it("ships actual PNGs with the advertised sizes and a separate maskable icon", async () => {
    const { icons } = await GET().json();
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

  it("pairs each portrait iPhone media query with an exact-size light and dark startup PNG", () => {
    const page = parseHtml(renderToStaticMarkup(createElement(RootLayout, null, null)));
    const head = elements(page).find(node => node.tagName === "head")!;
    const links = elements(head).filter(node => node.tagName === "link" && attribute(node, "rel") === "apple-touch-startup-image");
    const sizes = new Set<string>();
    links.forEach(link => {
      const media = attribute(link, "media") ?? "";
      const match = media.match(/^\(device-width: (\d+)px\) and \(device-height: (\d+)px\) and \(-webkit-device-pixel-ratio: ([23])\) and \(orientation: portrait\) and \(prefers-color-scheme: (light|dark)\)$/);
      expect(match, media).not.toBeNull();
      const [, w, h, scale, theme] = match!;
      const width = Number(w) * Number(scale);
      const height = Number(h) * Number(scale);
      const size = `${width}x${height}`;
      sizes.add(size);
      const href = `/splash/${size}-${theme}.png`;
      expect(attribute(link, "href")).toBe(href);
      const png = readFileSync(new URL(`../../../public${href}`, import.meta.url));
      expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([width, height]);
    });
    expect(sizes.size).toBeGreaterThanOrEqual(14);
    expect(links).toHaveLength(sizes.size * 2);
    expect(new Set(links.map(link => attribute(link, "href"))).size).toBe(links.length);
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
    expect(nextConfig.htmlLimitedBots?.test("Mozilla/5.0 Chrome/143.0 Safari/537.36")).not.toBe(true);
    expect(nextConfig.htmlLimitedBots?.test("Mozilla/5.0 Version/26.0 Mobile Safari/605.1.15")).not.toBe(true);
    expect(metadata.manifest).toBeUndefined();
    expect(metadata.appleWebApp).toBeUndefined();
    expect(metadata.icons).not.toHaveProperty("apple");

    const html = renderToStaticMarkup(createElement(RootLayout, null, null));
    const head = html.split("</head>")[0];
    for (const tag of [
      '<link rel="manifest" href="/manifest.webmanifest"',
      '<meta name="apple-mobile-web-app-capable" content="yes"',
      '<meta name="apple-mobile-web-app-title" content="随记"',
      '<meta name="apple-mobile-web-app-status-bar-style" content="default"',
      '<link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon.png"',
    ]) {
      expect(head).toContain(tag);
      expect(html.split(tag)).toHaveLength(2);
    }
  });
});
