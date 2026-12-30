import { z } from "./browser-validation";

function words(count: number, length: number) {
  return z.array(z.string().trim().min(1).max(length)).max(count)
    .transform(values => [...new Set(values)]).optional();
}

export const termMetaSchema = z.object({
  en: z.string().trim().max(120).optional(),
  aliases: words(12, 30),
  whenToUse: z.string().trim().max(600).optional(),
  caution: z.string().trim().max(600).optional(),
  related: words(10, 40),
  example: z.string().trim().max(800).optional(),
});

export type TermMeta = z.infer<typeof termMetaSchema>;

export function parseTermMeta(meta: unknown): TermMeta {
  const parsed = termMetaSchema.safeParse(meta);
  return parsed.success ? parsed.data : {};
}

export function normalizeTermKey(title: string, en = ""): string {
  return (title.trim() || en.trim()).replace(/\s+/g, " ").toLowerCase().slice(0, 160).replace(/[\uD800-\uDBFF]$/, "").trimEnd();
}
