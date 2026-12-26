import { expect, it } from "vitest";
import { normalizeTermKey, parseTermMeta, termMetaSchema } from "./term-meta";

it("trims optional fields, deduplicates words and strips unknown fields", () => {
  expect(parseTermMeta({
    en: " CLS ", aliases: [" 抖动 ", "抖动"], related: [" LCP", "LCP "], extra: true,
  })).toEqual({ en: "CLS", aliases: ["抖动"], related: ["LCP"] });
});

it("rejects invalid writes and tolerates missing or malformed stored data", () => {
  for (const invalid of [
    null, undefined, { aliases: "bad" }, { aliases: [" "] }, { aliases: Array(13).fill("x") },
    { aliases: ["x".repeat(31)] }, { related: Array(11).fill("x") }, { related: ["x".repeat(41)] },
    { en: "x".repeat(121) }, { whenToUse: "x".repeat(601) }, { caution: "x".repeat(601) },
    { example: "x".repeat(801) },
  ]) {
    expect(termMetaSchema.safeParse(invalid).success).toBe(false);
    expect(parseTermMeta(invalid)).toEqual({});
  }
});

it("prefers title, collapses whitespace, and bounds the case-insensitive key", () => {
  expect(normalizeTermKey(" Lazy \n LOADING ", "ignored")).toBe("lazy loading");
  expect(normalizeTermKey("  ", " CLS ")).toBe("cls");
  expect(normalizeTermKey("a".repeat(200))).toHaveLength(160);
});
