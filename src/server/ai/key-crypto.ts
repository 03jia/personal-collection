import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const VERSION = "v1";
const IV_BYTES = 12;

export class AiKeyConfigError extends Error {}

function readSecret(): Buffer {
  const raw = process.env.AI_KEY_SECRET?.trim();
  if (!raw) throw new AiKeyConfigError("服务器未配置 AI 加密密钥");
  const secret = Buffer.from(raw, "base64");
  if (secret.length !== 32) throw new AiKeyConfigError("服务器 AI 加密密钥格式不正确");
  return secret;
}

export function encryptApiKey(plain: string): string {
  const secret = readSecret();
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, secret, iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString("base64"), tag.toString("base64"), encrypted.toString("base64")].join(
    ":",
  );
}

export function decryptApiKey(payload: string): string {
  const secret = readSecret();
  const [version, iv, tag, data] = payload.split(":");
  if (version !== VERSION || !iv || !tag || !data) {
    throw new AiKeyConfigError("API Key 配置无效，请重新保存");
  }

  try {
    const decipher = createDecipheriv(ALGORITHM, secret, Buffer.from(iv, "base64"));
    decipher.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([
      decipher.update(Buffer.from(data, "base64")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new AiKeyConfigError("API Key 配置无效，请重新保存");
  }
}

export function apiKeyHint(key: string): string {
  return key.slice(-4);
}
