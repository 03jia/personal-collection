import { expect, it } from "vitest";
import type { Bookmark } from "@/server/db/bookmarks";
import { COMPOSE_TEMPLATES, composeTermsPrompt, type ComposeTemplateKey } from "./compose";

const term: Bookmark = {
  id: "1", url: "term://1", externalId: null, folderId: null, summary: null,
  siteName: null, faviconUrl: null, coverUrl: null, createdAt: "", updatedAt: "",
  kind: "term", title: "懒加载", note: "延后加载屏外图片", tags: ["慢", "慢"],
  meta: { en: "Lazy Loading", caution: "避开首屏" },
};

it.each(Object.keys(COMPOSE_TEMPLATES) as ComposeTemplateKey[])("combines %s with optional context and cautions", template => {
  const prompt = composeTermsPrompt([term], { template, includeCaution: true, customContext: "  图片站 " });
  expect(prompt.title).toContain(COMPOSE_TEMPLATES[template].label);
  expect(prompt.body).toContain(COMPOSE_TEMPLATES[template].instruction);
  expect(prompt.body).toContain("图片站");
  expect(prompt.body).toContain("懒加载（Lazy Loading）：延后加载屏外图片");
  expect(prompt.body).toContain("注意事项：避开首屏");
  expect(prompt.body).toContain("先建立基线");
  expect(prompt.tags).toEqual(["慢"]);
});

it("can omit both discipline and cautions", () => {
  const result = composeTermsPrompt([term], { template: "ui", includeCaution: false, includeDiscipline: false });
  expect(result.body).not.toMatch(/先建立基线|避开首屏/);
});

it("fits the Prompt limits and signals omitted text", () => {
  const terms = Array.from({ length: 20 }, (_, i) => ({ ...term, tags: [String(i)], note: "长".repeat(4000) }));
  const result = composeTermsPrompt(terms, { template: "general", includeCaution: true });
  expect(result.title.length).toBeLessThanOrEqual(120);
  expect(result.tags).toHaveLength(8);
  expect(result.body).toHaveLength(20000);
  expect(result.body).toContain("部分指令已省略");
  expect(result.body).toContain("先建立基线");
});
