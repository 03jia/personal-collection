import { and, eq, gt, lt } from "drizzle-orm";
import { getDb } from "./client";
import { authTokens } from "./schema";

export type AuthTokenType = "verify_email" | "reset_password";

/** 同一用户同一类型只保留一个有效 token，重新发送会让旧链接失效。 */
export async function issueAuthToken(
  userId: string,
  type: AuthTokenType,
  tokenHash: string,
  ttlMs: number,
): Promise<void> {
  const db = getDb();
  const now = new Date();

  await db.delete(authTokens).where(lt(authTokens.expiresAt, now));
  await db
    .delete(authTokens)
    .where(and(eq(authTokens.userId, userId), eq(authTokens.type, type)));
  await db.insert(authTokens).values({
    tokenHash,
    userId,
    type,
    expiresAt: new Date(now.getTime() + ttlMs),
  });
}

/** 清掉该用户所有未使用的 token；改密码后调用，避免旧链接继续可用。 */
export async function deleteUserAuthTokens(userId: string): Promise<void> {
  await getDb().delete(authTokens).where(eq(authTokens.userId, userId));
}

/** 一次性消费：删除并返回 userId；不存在、类型不符或已过期都返回 null。 */
export async function consumeAuthToken(
  tokenHash: string,
  type: AuthTokenType,
): Promise<string | null> {
  const rows = await getDb()
    .delete(authTokens)
    .where(
      and(
        eq(authTokens.tokenHash, tokenHash),
        eq(authTokens.type, type),
        gt(authTokens.expiresAt, new Date()),
      ),
    )
    .returning({ userId: authTokens.userId });

  return rows[0]?.userId ?? null;
}
