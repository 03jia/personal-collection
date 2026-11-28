import { safeHttpUrl } from "@/lib/validation";

const URL_PATTERN = /https?:\/\/[^\s，。！？；：、）》」]+/gi;
const TRAILING_PUNCTUATION = /[.,;:!?\)\]}'}"]+$/;

export function extractFirstUrl(body: string): string | null {
  const match = URL_PATTERN.exec(body);
  URL_PATTERN.lastIndex = 0;
  if (!match) return null;

  const candidate = match[0].replace(TRAILING_PUNCTUATION, "");
  return safeHttpUrl(candidate);
}
