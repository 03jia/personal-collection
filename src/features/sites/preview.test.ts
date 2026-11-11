import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  lookup: vi.fn(),
}));

vi.mock("node:dns/promises", () => ({
  default: { lookup: mocks.lookup },
  lookup: mocks.lookup,
}));

import { fetchSitePreview } from "./preview";

describe("fetchSitePreview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.lookup.mockResolvedValue([{ address: "93.184.216.34" }]);
  });

  it("keeps clamped metadata within the import schema limits", async () => {
    const long = "x".repeat(600);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        const html = `<html><head>
          <title>${long}</title>
          <meta name="description" content="${long}" />
          <meta property="og:site_name" content="${long}" />
        </head><body></body></html>`;
        return new Response(html, { headers: { "content-type": "text/html" } });
      }),
    );

    const preview = await fetchSitePreview("https://example.com");

    expect(preview.title).toHaveLength(200);
    expect(preview.summary).toHaveLength(500);
    expect(preview.siteName).toHaveLength(80);
    expect(preview.title.endsWith("…")).toBe(true);
    expect(preview.summary?.endsWith("…")).toBe(true);
    expect(preview.siteName?.endsWith("…")).toBe(true);
    vi.unstubAllGlobals();
  });
});
