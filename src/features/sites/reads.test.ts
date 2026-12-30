import { afterEach, describe, expect, it, vi } from "vitest";
import { READ_INPUT_MAX_LENGTH, readInput } from "@/lib/read-api";
import { checkExistingUrls, chunkSiteUrls, fetchImportMeta, previewSite } from "./reads";

const origin = "https://collection.example";

describe("site GET requests", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps private URL input in the header and preserves a Unicode preview URL", async () => {
    const url = `https://example.com/${"测".repeat(1300)}`;
    const mock = vi.fn(async (path: string, init: RequestInit) => {
      const request = new Request(new URL(path, origin), init);
      expect(request.method).toBe("GET");
      expect(request.url).toBe(`${origin}/api/sites`);
      expect(init.cache).toBe("no-store");
      expect(readInput(request)).toEqual({ expectedUserId: "owner", op: "preview", url });
      return Response.json({ ok: true, preview: { url } });
    });
    vi.stubGlobal("fetch", mock);

    expect(await previewSite("owner", url)).toMatchObject({ ok: true, preview: { url } });
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it("splits long duplicate-check inputs by encoded length and merges the replies", async () => {
    const urls = Array.from({ length: 50 }, (_, i) => `https://example.com/${i}?q=${"%E4%BD%A0".repeat(130)}`);
    const received: string[] = [];
    const mock = vi.fn(async (path: string, init: RequestInit) => {
      const request = new Request(new URL(path, origin), init);
      expect(request.headers.get("X-Collection-Query")!.length).toBeLessThanOrEqual(READ_INPUT_MAX_LENGTH);
      const input = readInput(request) as { op: string; urls: string[] };
      expect(input.op).toBe("existing");
      received.push(...input.urls);
      return Response.json({ ok: true, existing: input.urls.slice(0, 1) });
    });
    vi.stubGlobal("fetch", mock);

    const result = await checkExistingUrls("owner", urls);

    expect(received).toEqual(urls);
    expect(mock.mock.calls.length).toBeGreaterThan(4);
    expect(result).toEqual({ ok: true, existing: urls.filter((_, i) => i % 3 === 0) });
  });

  it("does not send the remaining batches after a duplicate check fails", async () => {
    const urls = Array.from({ length: 20 }, (_, i) => `https://example.com/${i}/${"%20".repeat(1200)}`);
    const failure = { ok: false, code: "UNAUTHENTICATED", message: "请重新登录" };
    const mock = vi.fn(async () => Response.json(failure, { status: 401 }));
    vi.stubGlobal("fetch", mock);

    expect(await checkExistingUrls("owner", urls)).toEqual(failure);
    expect(mock).toHaveBeenCalledTimes(4);
  });

  it("keeps metadata chunks within the URL count and header limits", async () => {
    const short = Array.from({ length: 30 }, (_, i) => `https://example.com/${i}`);
    const long = Array.from({ length: 4 }, (_, i) => `https://example.com/${i}/${"%20".repeat(600)}`);
    expect(chunkSiteUrls("importMeta", short, (url) => url, 25).map((chunk) => chunk.length))
      .toEqual([25, 5]);
    const chunks = chunkSiteUrls("importMeta", long, (url) => url, 25);
    expect(chunks.flat()).toEqual(long);
    expect(chunks).toHaveLength(2);

    const mock = vi.fn(async (path: string, init: RequestInit) => {
      const request = new Request(new URL(path, origin), init);
      expect(request.headers.get("X-Collection-Query")!.length).toBeLessThanOrEqual(READ_INPUT_MAX_LENGTH);
      expect(readInput(request)).toEqual({ expectedUserId: "owner", op: "importMeta", urls: chunks[0] });
      return Response.json({ ok: true, results: [] });
    });
    vi.stubGlobal("fetch", mock);

    expect(await fetchImportMeta("owner", chunks[0])).toEqual({ ok: true, results: [] });
    expect(mock).toHaveBeenCalledTimes(1);
  });
});
