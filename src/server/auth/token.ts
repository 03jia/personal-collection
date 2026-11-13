import { createHash, randomBytes } from "node:crypto";

export function hashAuthToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** 返回明文 token 与入库用的哈希；明文只出现在邮件链接里。 */
export function createAuthToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashAuthToken(token) };
}
