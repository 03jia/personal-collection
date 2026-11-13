import { headers } from "next/headers";
import { and, eq, lt, sql } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { rateLimits } from "@/server/db/schema";

// 固定窗口计数：Vercel 多实例共享 Postgres，避免内存计数在实例之间失效。
const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
const RETENTION_MS = 24 * 60 * 60 * 1000;

let lastCleanup = 0;

export type RateLimitResult = { ok: true } | { ok: false; retryAfterSeconds: number };

export async function consumeRateLimit(input: {
  bucket: string;
  key: string;
  limit: number;
  windowSeconds: number;
  cost?: number;
}): Promise<RateLimitResult> {
  const cost = Math.max(1, Math.floor(input.cost ?? 1));
  const now = new Date();
  const cutoff = new Date(now.getTime() - input.windowSeconds * 1000);
  const db = getDb();

  if (now.getTime() - lastCleanup > CLEANUP_INTERVAL_MS) {
    lastCleanup = now.getTime();
    await db
      .delete(rateLimits)
      .where(lt(rateLimits.windowStart, new Date(now.getTime() - RETENTION_MS)));
  }

  const rows = await db
    .insert(rateLimits)
    .values({ bucket: input.bucket, key: input.key, count: cost, windowStart: now })
    .onConflictDoUpdate({
      target: [rateLimits.bucket, rateLimits.key],
      set: {
        count: sql`case when ${rateLimits.windowStart} <= ${cutoff} then ${cost} else ${rateLimits.count} + ${cost} end`,
        windowStart: sql`case when ${rateLimits.windowStart} <= ${cutoff} then ${now} else ${rateLimits.windowStart} end`,
      },
    })
    .returning({ count: rateLimits.count, windowStart: rateLimits.windowStart });

  const row = rows[0];
  if (!row || row.count <= input.limit) return { ok: true };

  return {
    ok: false,
    retryAfterSeconds: Math.max(
      1,
      Math.ceil((row.windowStart.getTime() + input.windowSeconds * 1000 - now.getTime()) / 1000),
    ),
  };
}

export async function resetRateLimit(bucket: string, key: string): Promise<void> {
  await getDb()
    .delete(rateLimits)
    .where(and(eq(rateLimits.bucket, bucket), eq(rateLimits.key, key)));
}

// 仅用于展示，不暴露账号是否存在。
export function rateLimitMessage(retryAfterSeconds: number): string {
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  return `尝试过于频繁，请 ${minutes} 分钟后再试`;
}

const FETCH_LIMIT_PER_HOUR = 600;

export async function consumeFetchQuota(userId: string, cost = 1): Promise<boolean> {
  const result = await consumeRateLimit({
    bucket: "fetch-user",
    key: userId,
    limit: FETCH_LIMIT_PER_HOUR,
    windowSeconds: 60 * 60,
    cost,
  });
  return result.ok;
}

export const FETCH_QUOTA_MESSAGE = "请求过于频繁，请稍后再试";

export async function clientIp(): Promise<string> {
  const store = await headers();
  // 优先用平台设置的 x-real-ip；退回 x-forwarded-for 时取最后一个地址
  // （代理追加的那一跳），首个地址是客户端自己写的，可以伪造。
  const realIp = store.get("x-real-ip")?.trim();
  const lastHop = store.get("x-forwarded-for")?.split(",").pop()?.trim();
  const value = realIp || lastHop || "local";
  return value.slice(0, 100);
}
