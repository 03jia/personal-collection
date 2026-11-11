import { lookup } from "node:dns/promises";
import * as cheerio from "cheerio";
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

async function assertPublicUrl(url: URL): Promise<void> {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new PreviewError("只支持 http/https 链接");
  }
  if (hostnameIsPrivate(url.hostname)) {
    throw new PreviewError("不能抓取本机或内网地址");
  }

  let addresses: { address: string }[];
  try {
    addresses = await lookup(url.hostname, { all: true, verbatim: true });
  } catch {
    throw new PreviewError("域名解析失败");
  }
  if (addresses.length === 0 || addresses.some((item) => hostnameIsPrivate(item.address))) {
    throw new PreviewError("不能抓取本机或内网地址");
  }
}

async function request(
  url: URL,
  redirectsLeft: number,
  signal: AbortSignal,
): Promise<Response> {
  await assertPublicUrl(url);

  const response = await fetch(url, {
    redirect: "manual",
    signal,
    headers: {
      accept: "text/html,application/xhtml+xml",
      "user-agent": "PersonalCollection/0.1 (+bookmark metadata fetcher)",
    },
  });

  if (response.status >= 300 && response.status < 400) {
    if (redirectsLeft <= 0) throw new PreviewError("重定向次数过多");
    const location = response.headers.get("location");
    if (!location) throw new PreviewError("重定向缺少目标地址");
    return request(new URL(location, url), redirectsLeft - 1, signal);
  }

  return response;
}

async function readLimited(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";

  const decoder = new TextDecoder("utf-8");
  let received = 0;
  let html = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > MAX_BYTES) {
      await reader.cancel();
      throw new PreviewError("页面超过 2MB，无法抓取");
    }
    html += decoder.decode(value, { stream: true });
  }

  return html + decoder.decode();
}

function metaContent($: cheerio.CheerioAPI, selector: string): string | null {
  return $(selector).first().attr("content")?.trim() || null;
}

function resolveUrl(value: string | undefined, base: string): string | null {
  if (!value) return null;
  try {
    return new URL(value, base).toString();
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

export async function fetchSitePreview(
  rawUrl: string,
  options: { deadline?: number } = {},
): Promise<SitePreview> {
  const normalized = normalizeUrl(rawUrl);
  if (!normalized) throw new PreviewError("链接格式不正确");

  const remaining = options.deadline ? options.deadline - Date.now() : TIMEOUT_MS;
  if (remaining <= 0) throw new PreviewError("抓取超时");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.min(TIMEOUT_MS, remaining));

  try {
    const response = await request(new URL(normalized), MAX_REDIRECTS, controller.signal);
    if (!response.ok) throw new PreviewError(`目标站点返回 ${response.status}`);

    const contentType = response.headers.get("content-type") ?? "";
    if (contentType && !contentType.includes("html") && !contentType.includes("text/plain")) {
      throw new PreviewError("该链接不是网页");
    }

    const html = await readLimited(response);
    const finalUrl = response.url || normalized;
    const $ = cheerio.load(html);
    const origin = new URL(finalUrl);

    const description =
      metaContent($, 'meta[property="og:description"]') ??
      metaContent($, 'meta[name="description"]') ??
      metaContent($, 'meta[name="twitter:description"]');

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
        resolveUrl($('link[rel~="icon"]').first().attr("href"), finalUrl) ??
        resolveUrl("/favicon.ico", finalUrl),
      coverUrl:
        resolveUrl(metaContent($, 'meta[property="og:image"]') ?? undefined, finalUrl) ??
        resolveUrl(metaContent($, 'meta[name="twitter:image"]') ?? undefined, finalUrl),
    };
  } catch (error) {
    if (error instanceof PreviewError) throw error;
    if (error instanceof Error && error.name === "AbortError") throw new PreviewError("抓取超时");
    throw new PreviewError("无法访问该链接");
  } finally {
    clearTimeout(timer);
  }
}
