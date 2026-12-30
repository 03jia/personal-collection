import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  lookup: vi.fn(),
  close: vi.fn(async () => {}),
  agentOptions: [] as unknown[],
}));

vi.mock("node:dns/promises", () => ({
  default: { lookup: mocks.lookup },
  lookup: mocks.lookup,
}));

vi.mock("undici", () => ({
  Agent: class {
    constructor(options: unknown) {
      mocks.agentOptions.push(options);
    }
    async close() {
      await mocks.close();
    }
  },
}));

import { fetchSitePreview, fetchSiteContent, PreviewError } from "./preview";

describe("fetchSitePreview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.agentOptions.length = 0;
    mocks.lookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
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

  it("decodes non-UTF-8 pages using the declared charset", async () => {
    const html = `<html><head><meta charset="gbk"><title>中文标题</title></head>
      <body><main>${"这是正文内容。".repeat(20)}</main></body></html>`;
    const bytes = gbkBytes(html);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(bytes, { headers: { "content-type": "text/html" } })),
    );

    const content = await fetchSiteContent("https://example.com");

    expect(content.title).toBe("中文标题");
    expect(content.text).toContain("这是正文内容");
    vi.unstubAllGlobals();
  });

  it("falls back to JSON-LD description when meta tags are missing", async () => {
    const html = `<html><head><title>Page</title>
      <script type="application/ld+json">{"@type":"Article","description":"来自 JSON-LD 的描述"}</script>
      </head><body><main>${"x".repeat(200)}</main></body></html>`;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(html, { headers: { "content-type": "text/html" } })),
    );

    const preview = await fetchSitePreview("https://example.com");

    expect(preview.summary).toBe("来自 JSON-LD 的描述");
    vi.unstubAllGlobals();
  });

  it("retains Open Graph priority and excludes unrelated elements from the main article", async () => {
    const html = `<title>Title</title><meta property="og:title" content="A &amp; B">
      <meta name="description" content="Fallback"><meta property="og:description" content="Primary">
      <header>Header</header><article>Other article</article>
      <main>First <b>line</b><nav>Menu</nav><script>Script</script>
      <aside>Sidebar</aside> Last</main><footer>Footer</footer>`;
    vi.stubGlobal("fetch", vi.fn(async () => new Response(html, { headers: { "content-type": "text/html" } })));
    try {
      await expect(fetchSiteContent("https://example.com")).resolves.toEqual({
        title: "A & B", description: "Primary", text: "First line Last",
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("maps blocked responses to a readable error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("blocked", { status: 403 })),
    );

    await expect(fetchSiteContent("https://example.com")).rejects.toThrow(
      "目标站点拒绝访问（可能需要登录或禁止抓取）",
    );
    await expect(fetchSiteContent("https://example.com")).rejects.toBeInstanceOf(PreviewError);
    vi.unstubAllGlobals();
  });

  it("pins the connection to the validated DNS address", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<html><head><title>Pinned</title></head></html>", {
        headers: { "content-type": "text/html" },
      })),
    );

    const preview = await fetchSitePreview("https://example.com");

    expect(preview.title).toBe("Pinned");
    const options = mocks.agentOptions[0] as {
      connect: { lookup: (hostname: string, options: unknown, callback: (error: Error | null, address: string, family: number) => void) => void };
    };
    const lookup = vi.fn();
    options.connect.lookup("example.com", {}, lookup);
    expect(lookup).toHaveBeenCalledWith(null, "93.184.216.34", 4);
    expect(mocks.close).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it.each([
    { address: "93.184.216.34", family: 4 },
    { address: "2606:4700:4700::1111", family: 6 },
  ])("returns only the pinned IPv$family address when Node requests a list", async (resolved) => {
    mocks.lookup.mockResolvedValueOnce([resolved, { address: "93.184.216.35", family: 4 }]);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<title>Test</title>", {
      headers: { "content-type": "text/html" },
    })));
    try {
      await fetchSitePreview("https://example.com");
      const options = mocks.agentOptions[0] as { connect: { lookup: import("node:net").LookupFunction } };
      const callback = vi.fn();
      options.connect.lookup("example.com", { all: true }, callback);
      expect(callback).toHaveBeenCalledExactlyOnceWith(null, [resolved]);
      expect(mocks.lookup).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("rejects redirect targets that resolve to a private address", async () => {
    mocks.lookup
      .mockResolvedValueOnce([{ address: "93.184.216.34", family: 4 }])
      .mockResolvedValueOnce([{ address: "169.254.169.254", family: 4 }]);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(null, { status: 302, headers: { location: "http://rebind.example/" } }),
      ),
    );

    await expect(fetchSitePreview("https://example.com")).rejects.toThrow(
      "不能抓取本机或内网地址",
    );
    expect(mocks.lookup).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });

  it("rejects non-web schemes in preview metadata URLs", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          `<html><head>
            <link rel="icon" href="javascript:alert(1)">
            <meta property="og:image" content="data:text/html,<script>alert(1)</script>">
          </head></html>`,
          { headers: { "content-type": "text/html" } },
        ),
      ),
    );

    const preview = await fetchSitePreview("https://example.com");

    expect(preview.faviconUrl).toBe("https://example.com/favicon.ico");
    expect(preview.coverUrl).toBeNull();
    vi.unstubAllGlobals();
  });

  it("sends a modern browser user-agent, respects favicon extraction priority, and skips cover images", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        `<html><head>
          <link rel="shortcut icon" href="/shortcut.ico">
          <link rel="icon" href="/icon.png">
          <link rel="apple-touch-icon" href="/apple-touch.png">
          <meta name="twitter:image:src" content="/tw-src.png">
          <meta name="twitter:image" content="/tw.png">
          <meta property="og:image" content="/og.png">
          <meta property="og:image:secure_url" content="https://cdn.example.com/og-secure.png">
        </head></html>`,
        { headers: { "content-type": "text/html" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const preview = await fetchSitePreview("https://example.com");

    expect(preview.faviconUrl).toBe("https://example.com/apple-touch.png");
    expect(preview.coverUrl).toBeNull();
    const init = (fetchMock.mock.calls[0] as unknown[] | undefined)?.[1] as
      | { headers?: Record<string, string> }
      | undefined;
    expect(init?.headers?.["user-agent"]).toContain("Mozilla/5.0");
    vi.unstubAllGlobals();
  });

  it("always returns null coverUrl even when twitter:image:src is present", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          `<html><head>
            <meta name="twitter:image:src" content="/fallback-cover.png">
          </head></html>`,
          { headers: { "content-type": "text/html" } },
        ),
      ),
    );

    const preview = await fetchSitePreview("https://example.com");

    expect(preview.coverUrl).toBeNull();
    vi.unstubAllGlobals();
  });
});

/** 用 GBK 编码字符串，模拟 GBK 站点返回的字节。 */
function gbkBytes(text: string): ArrayBuffer {
  const table: Record<string, number[]> = {
    中: [0xd6, 0xd0],
    文: [0xce, 0xc4],
    标: [0xb1, 0xea],
    题: [0xcc, 0xe2],
    这: [0xd5, 0xe2],
    是: [0xca, 0xc7],
    正: [0xd5, 0xfd],
    内: [0xc4, 0xda],
    容: [0xc8, 0xdd],
    "。": [0xa1, 0xa3],
  };
  const out: number[] = [];
  for (const char of text) {
    const mapped = table[char];
    if (mapped) out.push(...mapped);
    else out.push(char.charCodeAt(0) & 0xff);
  }
  return new Uint8Array(out).buffer;
}
