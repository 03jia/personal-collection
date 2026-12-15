import { lookup } from "node:dns/promises";
import * as cheerio from "cheerio";
import { Agent } from "undici";
import { hostnameIsPrivate, normalizeUrl } from "@/lib/validation";

const MAX_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 8000;
const MAX_REDIRECTS = 3;

export type SitePreview = {
  url: string;
  title: string;
  summary: string | null;
  siteName: string | null;
  faviconUrl: string | null;
  coverUrl: string | null;
};

export class PreviewError extends Error {}

type PinnedFetchInit = RequestInit & { dispatcher?: Agent };

/** 把校验过的 IP 直接交给连接层，避免校验与连接之间重新解析 DNS。 */
function pinnedDispatcher(address: string, family: number) {
  return new Agent({
    connect: {
      lookup: (_hostname, _options, callback) => callback(null, address, family),
    },
  });
}

async function resolvePublicAddress(url: URL): Promise<{ address: string; family: number }> {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new PreviewError("只支持 http/https 链接");
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  if (hostnameIsPrivate(hostname)) {
    throw new PreviewError("不能抓取本机或内网地址");
  }

  let addresses: { address: string; family: number }[];
  try {
    addresses = await lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new PreviewError("域名解析失败");
  }
  if (
    addresses.length === 0 ||
    addresses.some((item) => hostnameIsPrivate(item.address))
  ) {
    throw new PreviewError("不能抓取本机或内网地址");
  }
  return { address: addresses[0].address, family: addresses[0].family };
}

async function request(
  url: URL,
  redirectsLeft: number,
  signal: AbortSignal,
): Promise<{ response: Response; finalUrl: string }> {
  const resolved = await resolvePublicAddress(url);
  const dispatcher = pinnedDispatcher(resolved.address, resolved.family);

  return fetch(url, {
    redirect: "manual",
    signal,
    dispatcher,
    headers: {
      accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "accept-language": "zh-CN,zh;q=0.9,en;q=0.8",
      "user-agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    },
  } as PinnedFetchInit).then(
    async (response) => {
      if (response.status >= 300 && response.status < 400) {
        await response.body?.cancel();
        await dispatcher.close();
        if (redirectsLeft <= 0) throw new PreviewError("重定向次数过多");
        const location = response.headers.get("location");
        if (!location) throw new PreviewError("重定向缺少目标地址");
        const next = new URL(location, url);
        if (next.protocol !== "http:" && next.protocol !== "https:") {
          throw new PreviewError("只支持 http/https 链接");
        }
        return request(next, redirectsLeft - 1, signal);
      }

      // 读取完整响应后关闭 dispatcher，再返回新的独立 Response，避免连接被提前释放。
      let bytes: Uint8Array;
      try {
        bytes = await readLimited(response);
      } finally {
        await dispatcher.close();
      }
      return {
        response: new Response(bytes.buffer as ArrayBuffer, {
          status: response.status,
          statusText: response.statusText,
          headers: response.headers,
        }),
        finalUrl: url.toString(),
      };
    },
    async (error) => {
      await dispatcher.close();
      throw error;
    },
  );
}

async function readLimited(response: Response): Promise<Uint8Array> {
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array();

  const chunks: Uint8Array[] = [];
  let received = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > MAX_BYTES) {
      await reader.cancel();
      throw new PreviewError("页面超过 2MB，无法抓取");
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

function headerCharset(contentType: string | null): string | null {
  const match = /charset\s*=\s*["']?([\w-]+)/i.exec(contentType ?? "");
  return match ? match[1] : null;
}

function metaCharset(bytes: Uint8Array): string | null {
  // 头部按 latin1 预读，避免在未知编码下解码失败；只用于找 charset 声明。
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 2048));
  const match = /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(head);
  return match ? match[1] : null;
}

function decodeHtml(bytes: Uint8Array, contentType: string | null): string {
  const charset = headerCharset(contentType) ?? metaCharset(bytes) ?? "utf-8";
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

function statusError(status: number): PreviewError {
  if (status === 401 || status === 403) {
    return new PreviewError("目标站点拒绝访问（可能需要登录或禁止抓取）");
  }
  if (status === 404) return new PreviewError("目标页面不存在");
  if (status === 429) return new PreviewError("目标站点限流，请稍后重试");
  if (status >= 500) return new PreviewError("目标站点暂时不可用");
  return new PreviewError(`目标站点返回 ${status}`);
}

function networkError(error: unknown): PreviewError {
  if (error instanceof PreviewError) return error;
  if (error instanceof Error && error.name === "AbortError") return new PreviewError("抓取超时");

  const code = (error as { cause?: { code?: string } })?.cause?.code;
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return new PreviewError("域名解析失败");
  if (code === "UND_ERR_CONNECT_TIMEOUT" || code === "ETIMEDOUT") {
    return new PreviewError("连接目标站点超时");
  }
  if (code === "ECONNREFUSED") return new PreviewError("目标站点拒绝连接");
  if (code === "ECONNRESET") return new PreviewError("连接被目标站点中断");
  if (code?.startsWith("CERT_") || code === "UNABLE_TO_VERIFY_LEAF_SIGNATURE") {
    return new PreviewError("目标站点证书无效");
  }
  return new PreviewError("无法访问该链接");
}

function metaContent($: cheerio.CheerioAPI, selector: string): string | null {
  return $(selector).first().attr("content")?.trim() || null;
}

function jsonLdDescription($: cheerio.CheerioAPI): string | null {
  for (const element of $('script[type="application/ld+json"]').toArray()) {
    const raw = $(element).text().trim();
    if (!raw) continue;
    try {
      const parsed: unknown = JSON.parse(raw);
      const nodes = Array.isArray(parsed) ? parsed : [parsed];
      for (const node of nodes) {
        const description = (node as { description?: unknown })?.description;
        if (typeof description === "string" && description.trim()) {
          return description.trim();
        }
      }
    } catch {
      // 非 JSON 的 ld+json 直接跳过。
    }
  }
  return null;
}

function pageDescription($: cheerio.CheerioAPI): string | null {
  return (
    metaContent($, 'meta[property="og:description"]') ??
    metaContent($, 'meta[name="description"]') ??
    metaContent($, 'meta[name="twitter:description"]') ??
    jsonLdDescription($)
  );
}

function resolveUrl(value: string | undefined, base: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value, base);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function clamp(value: string | null, max: number): string | null {
  if (!value) return null;
  const trimmed = value.replace(/\s+/g, " ").trim();
  if (!trimmed) return null;
  return trimmed.length > max ? `${trimmed.slice(0, max - 1)}…` : trimmed;
}

type LoadedPage = {
  $: cheerio.CheerioAPI;
  finalUrl: string;
  origin: URL;
};

async function loadPage(rawUrl: string, deadline?: number): Promise<LoadedPage> {
  const normalized = normalizeUrl(rawUrl);
  if (!normalized) throw new PreviewError("链接格式不正确");

  const remaining = deadline ? deadline - Date.now() : TIMEOUT_MS;
  if (remaining <= 0) throw new PreviewError("抓取超时");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.min(TIMEOUT_MS, remaining));

  try {
    const { response, finalUrl } = await request(new URL(normalized), MAX_REDIRECTS, controller.signal);
    if (!response.ok) {
      await response.body?.cancel();
      throw statusError(response.status);
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (contentType && !contentType.includes("html") && !contentType.includes("text/plain")) {
      await response.body?.cancel();
      throw new PreviewError("该链接不是网页");
    }

    const bytes = await response.arrayBuffer();
    const html = decodeHtml(new Uint8Array(bytes), contentType);
    return {
      $: cheerio.load(html),
      finalUrl,
      origin: new URL(finalUrl),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchSitePreview(
  rawUrl: string,
  options: { deadline?: number } = {},
): Promise<SitePreview> {
  try {
    const { $, finalUrl, origin } = await loadPage(rawUrl, options.deadline);

    const description = pageDescription($);

    const title =
      clamp(metaContent($, 'meta[property="og:title"]'), 200) ??
      clamp($("title").first().text(), 200) ??
      origin.hostname.replace(/^www\./, "");

    return {
      url: normalizeUrl(finalUrl) ?? finalUrl,
      title,
      summary: clamp(description, 500),
      siteName:
        clamp(metaContent($, 'meta[property="og:site_name"]'), 80) ??
        origin.hostname.replace(/^www\./, ""),
      faviconUrl:
        resolveUrl($('link[rel="apple-touch-icon"]').first().attr("href"), finalUrl) ??
        resolveUrl($('link[rel~="icon"]').first().attr("href"), finalUrl) ??
        resolveUrl($('link[rel="shortcut icon"]').first().attr("href"), finalUrl) ??
        resolveUrl("/favicon.ico", finalUrl),
      coverUrl:
        resolveUrl(metaContent($, 'meta[property="og:image:secure_url"]') ?? undefined, finalUrl) ??
        resolveUrl(metaContent($, 'meta[property="og:image"]') ?? undefined, finalUrl) ??
        resolveUrl(metaContent($, 'meta[name="twitter:image"]') ?? undefined, finalUrl) ??
        resolveUrl(metaContent($, 'meta[name="twitter:image:src"]') ?? undefined, finalUrl),
    };
  } catch (error) {
    throw networkError(error);
  }
}

export type SiteContent = {
  title: string;
  description: string | null;
  text: string;
};

export async function fetchSiteContent(rawUrl: string): Promise<SiteContent> {
  try {
    const { $, origin } = await loadPage(rawUrl);

    const description = pageDescription($);
    const title =
      clamp(metaContent($, 'meta[property="og:title"]'), 200) ??
      clamp($("title").first().text(), 200) ??
      origin.hostname.replace(/^www\./, "");

    $("script, style, noscript, svg, nav, header, footer, aside, form").remove();
    const main = $("main").first();
    const article = $("article").first();
    const root = main.length > 0 ? main : article.length > 0 ? article : $("body");
    const text = root
      .text()
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 20_000);

    return {
      title,
      description: clamp(description, 500),
      text,
    };
  } catch (error) {
    throw networkError(error);
  }
}
