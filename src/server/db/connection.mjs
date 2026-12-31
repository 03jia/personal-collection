import { join } from "node:path";

const supabaseHost = /^(?:db\.[a-z0-9-]+\.supabase\.co|[a-z0-9-]+\.pooler\.supabase\.com)$/i;

/**
 * pg 会优先使用连接串内的 TLS 配置。集中在这里设置 verify-full，
 * 保留 sslrootcert 等证书参数，不在 Pool 上再传互相覆盖的 ssl 对象。
 * @param {string} raw
 */
export function databaseConnectionString(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    // URL 构造异常可能带有完整连接串。
    throw new Error("数据库连接地址无效");
  }
  const params = url.searchParams;
  // 与 pg 一致，查询参数里的最后一个 host 优先于 URL 主机。
  const host = params.getAll("host").at(-1) || url.hostname;
  if (!host || !["postgres:", "postgresql:"].includes(url.protocol)) {
    throw new Error("数据库连接地址无效");
  }
  const local = host.startsWith("/") || ["localhost", "127.0.0.1", "[::1]", "::1"].includes(host.toLowerCase());
  const explicitTls = params.getAll("sslmode").some(mode => mode !== "disable")
    || params.getAll("ssl").some(value => !["0", "false"].includes(value))
    || ["sslrootcert", "sslcert", "sslkey"].some(name => params.has(name))
    || params.get("sslnegotiation") === "direct";
  const verify = !local || explicitTls;
  if (verify && process.env.NODE_TLS_REJECT_UNAUTHORIZED === "0") {
    throw new Error("数据库连接需要启用 TLS 证书校验");
  }
  params.delete("ssl");
  params.delete("uselibpqcompat");
  params.set("sslmode", verify ? "verify-full" : "disable");
  // pg 会用 sslrootcert 替换默认信任根，只对 Supabase 数据库地址设置。
  if (supabaseHost.test(host) && !params.getAll("sslrootcert").at(-1)) {
    params.set("sslrootcert", join(process.cwd(), "src/server/db/certs/prod-ca-2021.crt"));
  }
  return url.toString();
}
