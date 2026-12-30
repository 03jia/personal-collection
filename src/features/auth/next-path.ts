import { MAX_NEXT_PATH_LENGTH } from "@/lib/return-path";

export function safeNextPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const next = value.trim();
  if (!next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return null;
  if (/[\u0000-\u001f\u007f]/.test(next)) return null;
  return next.slice(0, MAX_NEXT_PATH_LENGTH);
}
