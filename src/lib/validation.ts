export function normalizeUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") return null;

  url.hash = "";
  url.hostname = url.hostname.toLowerCase().replace(/^www\./, "");
  url.username = "";
  url.password = "";

  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_|fbclid$|gclid$|ref$|spm$)/i.test(key)) url.searchParams.delete(key);
  }

  if (url.pathname.length > 1 && url.pathname.endsWith("/")) {
    url.pathname = url.pathname.slice(0, -1);
  }

  return url.toString().replace(/\/$/, "");
}

export function toHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withProtocol = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  return normalizeUrl(withProtocol);
}

export function isHttpUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/** 渲染 href/src 前再过一遍协议检查，避免历史数据里的非 http(s) 链接被执行。 */
export function safeHttpUrl(raw: string | null | undefined): string | null {
  return raw && isHttpUrl(raw) ? raw : null;
}

/** 自动加载的图片和图标服务不应访问已知的本地、内部或测试地址。用户仍可主动打开收藏。 */
export function publicImageHost(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    if (!host.includes(".") || hostnameIsPrivate(host) || /\.(local|lan|test|invalid|onion|home\.arpa)$/.test(host)) return null;
    return host;
  } catch {
    return null;
  }
}

export function safeImageUrl(raw: string | null): string | null {
  return raw && publicImageHost(raw) ? raw : null;
}

const LOCAL_AVATAR_PATTERN = /^\/api\/avatar\?v=[a-f0-9]{8,16}$/;

/** 仅放行同源上传头像接口的带版本号路径。 */
export function isLocalAvatarUrl(raw: string): boolean {
  return LOCAL_AVATAR_PATTERN.test(raw);
}

/** 头像地址只允许合法 http(s) 外链或本站上传头像路径。 */
export function safeAvatarUrl(raw: string | null | undefined): string | null {
  return raw && (isHttpUrl(raw) || isLocalAvatarUrl(raw)) ? raw : null;
}

export function siteDomain(raw: string | null | undefined): string {
  if (!raw) return "";
  try {
    return new URL(raw).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function ipv4ToBytes(value: string): number[] {
  return value.split(".").map((part) => {
    if (/^0x[0-9a-f]+$/i.test(part)) return Number.parseInt(part.slice(2), 16);
    if (/^0[0-7]+$/.test(part)) return Number.parseInt(part, 8);
    if (/^\d+$/.test(part)) return Number(part);
    return Number.NaN;
  });
}

function privateIpv4(bytes: number[]): boolean {
  if (bytes.length !== 4 || bytes.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return true;
  }
  const [a, b] = bytes;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0 && bytes[2] === 0) return true;
  if (a === 192 && b === 0 && bytes[2] === 2) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

function privateIpv6(address: string): boolean {
  const value = address.toLowerCase();
  const mappedIpv4 = /\[?::ffff:(\d{1,3}(?:\.\d{1,3}){3})\]?$/.exec(value);
  if (mappedIpv4) return hostnameIsPrivate(mappedIpv4[1]);

  const mappedHex = /\[?::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})\]?$/.exec(value);
  if (mappedHex) {
    const high = Number.parseInt(mappedHex[1], 16);
    const low = Number.parseInt(mappedHex[2], 16);
    return hostnameIsPrivate(`${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`);
  }

  if (value === "::1" || value === "::" || value.startsWith("fc") || value.startsWith("fd")) {
    return true;
  }
  return value.startsWith("fe8") || value.startsWith("fe9") || value.startsWith("fea") || value.startsWith("feb");
}

function isIpv4Literal(host: string): boolean {
  if (!/^[0-9a-fx.]+$/i.test(host)) return false;
  const parts = host.split(".");
  return parts.every((part) => /^0x[0-9a-f]+$/i.test(part) || /^\d+$/.test(part));
}

/** 拒绝本机、回环、私网、链路本地、保留段与 IPv4 映射地址。 */
export function hostnameIsPrivate(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");

  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal")) return true;

  // 纯数字/十六进制/八进制以及缩短写法（如 127.1）都按 IPv4 处理；
  // 不完整的四段形式一律视为内网，避免绕过校验。
  if (isIpv4Literal(host)) {
    const bytes = ipv4ToBytes(host);
    if (bytes.length !== 4) return true;
    return privateIpv4(bytes);
  }
  if (host.includes(":")) return privateIpv6(host);
  return false;
}
