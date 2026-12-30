import { lookup } from "node:dns/promises";
import { attribute, elements, parseHtml, textOf, type HtmlDocument, type HtmlElement } from "@/server/html";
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
      lookup: (_hostname, options, callback) => {
        // Node 自动选择地址族时要求列表。两种调用都只允许已校验的这一个地址。
        if (options.all) callback(null, [{ address, family }]);
        else callback(null, address, family);
      },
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

function metaContent(nodes: HtmlElement[], key: "property" | "name", value: string): string | null {
  const meta = nodes.find(node => node.tagName === "meta" && attribute(node, key) === value);
  return attribute(meta, "content")?.trim() || null;
}

function jsonLdDescription(nodes: HtmlElement[]): string | null {
  for (const element of nodes) {
    if (element.tagName !== "script" || attribute(element, "type")?.toLowerCase() !== "application/ld+json") continue;
    const raw = textOf(element).trim();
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

function pageDescription(nodes: HtmlElement[]): string | null {
  return (
    metaContent(nodes, "property", "og:description") ??
    metaContent(nodes, "name", "description") ??
    metaContent(nodes, "name", "twitter:description") ??
    jsonLdDescription(nodes)
  );
}

function pageTitle(nodes: HtmlElement[], origin: URL) {
  return clamp(metaContent(nodes, "property", "og:title"), 200) ??
    clamp(textOf(nodes.find(node => node.tagName === "title")), 200) ??
    origin.hostname.replace(/^www\./, "");
}

function resolveUrl(value: string | undefined, base: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value, base);
    if (url.href.length > 2000 || url.username || url.password) return null;
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

function clamp(value: string | null, max: number): string | null {
  if (!value) return null;
  const trimmed = value.replaceAll("\0", "").replace(/\s+/g, " ").trim();
  if (!trimmed) return null;
  return trimmed.length > max ? `${trimmed.slice(0, max - 1)}…` : trimmed;
}

type LoadedPage = {
  document: HtmlDocument;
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
      document: parseHtml(html),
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
    const { document, finalUrl, origin } = await loadPage(rawUrl, options.deadline);
    const nodes = elements(document);
    const links = nodes.filter(node => node.tagName === "link");
    const icon = (rel: string) => {
      const link = links.find(node => {
        const value = attribute(node, "rel")?.toLowerCase();
        return rel === "icon" ? value?.split(/\s+/).includes(rel) : value === rel;
      });
      return resolveUrl(attribute(link, "href"), finalUrl);
    };

    return {
      url: normalizeUrl(finalUrl) ?? finalUrl,
      title: pageTitle(nodes, origin).slice(0, 200),
      summary: clamp(pageDescription(nodes), 500),
      siteName:
        clamp(metaContent(nodes, "property", "og:site_name"), 80) ??
        origin.hostname.replace(/^www\./, "").slice(0, 80),
      faviconUrl:
        icon("apple-touch-icon") ?? icon("icon") ?? icon("shortcut icon") ??
        resolveUrl("/favicon.ico", finalUrl),
      coverUrl: null,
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
    const { document, origin } = await loadPage(rawUrl);
    const nodes = elements(document);
    const ignored = new Set(["script", "style", "noscript", "svg", "nav", "header", "footer", "aside", "form"]);
    const content = elements(document, ignored);
    const root = content.find(node => node.tagName === "main") ??
      content.find(node => node.tagName === "article") ?? content.find(node => node.tagName === "body");
    const text = textOf(root, ignored)
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 20_000);

    return {
      title: pageTitle(nodes, origin),
      description: clamp(pageDescription(nodes), 500),
      text,
    };
  } catch (error) {
    throw networkError(error);
  }
}
