import { expect, it } from "vitest";
import type { Bookmark, Folder } from "@/server/db/bookmarks";
import { exportTermsMarkdown, parseTermImportInput, TERM_EXTRACTION_PROMPT } from "./import-parse";

const raw = { title: "  CLS  ", summary: "布局偏移", prompt: "预留图片尺寸" };

it("accepts a single term object and still explains malformed wrappers and missing fields", () => {
  const single = parseTermImportInput(JSON.stringify(raw));
  expect(single).toEqual(parseTermImportInput(JSON.stringify([raw])));
  expect(parseTermImportInput('{"名称":"预加载"}').errors[0]).toContain("prompt");
  expect(parseTermImportInput('{"terms":{}}').errors[0]).toContain("数组");
});

it("parses the extraction prompt's example as an importable record", () => {
  const example = TERM_EXTRACTION_PROMPT.split("\n").find(line => line.startsWith("[{"))!;
  const result = parseTermImportInput(example);
  expect(result.errors).toEqual([]);
  expect(result.items[0]).toMatchObject({ title: "懒加载", folderPath: ["前端", "性能优化"] });
});

it("accepts fenced JSON and bilingual field names with bounded clean values", () => {
  const data = { terms: [
    { ...raw, tags: ["慢", " 慢 ", "x".repeat(30)], domain: "前端 / 性能", aliases: ["抖动"] },
    { 中文名称: "延迟", 英文名称: " Latency ", 所属领域: ["网络"], 通俗解释: "等待时间", 指令: "测量",
      标签: "慢，卡", 口语别名: "不流畅、卡", 注意事项: "成本", 适用场景: "加载", 相关术语: "RTT", 实践案例: "首页" },
  ] };
  const { items, errors } = parseTermImportInput("```json\n" + JSON.stringify(data) + "\n```");
  expect(errors).toEqual([]);
  expect(items[0]).toMatchObject({ title: "CLS", note: raw.prompt, externalId: "cls",
    tags: ["慢", "x".repeat(20)], folderPath: ["前端", "性能"], meta: { aliases: ["抖动"] } });
  expect(items[1]).toMatchObject({ title: "延迟", folderPath: ["网络"], tags: ["慢", "卡"],
    meta: { en: "Latency", aliases: ["不流畅", "卡"], whenToUse: "加载", caution: "成本",
      related: ["RTT"], example: "首页" } });
});

it("keeps valid records while numbering missing fields, and limits input to 100", () => {
  const data = [raw, null, { title: "缺失" }, ...Array(100).fill(raw)];
  const result = parseTermImportInput(JSON.stringify(data));
  expect(result.items).toHaveLength(98);
  expect(result.errors.join("\n")).toMatch(/100.*103/);
  expect(result.errors[1]).toContain("第 2 条");
  expect(result.errors[2]).toMatch(/第 3 条.*summary.*note/);
  expect(parseTermImportInput("bad").errors).toHaveLength(1);
});

it("reads Markdown headings with multiline instructions and reports incomplete blocks", () => {
  const result = parseTermImportInput("```markdown\n" + `
## 懒加载 (Lazy Loading)
- 领域：前端 > 性能
- 解释：用到才加载
- 指令：先测量
  再修改
- 标签：慢、卡
## 不完整
- 解释：缺指令
` + "```");
  expect(result.items[0]).toMatchObject({ title: "懒加载", meta: { en: "Lazy Loading" },
    folderPath: ["前端", "性能"], note: "先测量\n再修改", tags: ["慢", "卡"] });
  expect(result.errors[0]).toMatch(/第 2 条.*note/);
});

it("reads a Markdown table with escaped separators", () => {
  const result = parseTermImportInput(`| 术语 | 解释 | 指令 | 领域 |
| :--- | ---: | --- | --- |
| A | B | C\\|D | E |`);
  expect(result.errors).toEqual([]);
  expect(result.items[0]).toMatchObject({ title: "A", summary: "B", note: "C|D", folderPath: ["E"] });
});

it("groups by full domain path and appends unfiled terms last", () => {
  const folders: Folder[] = [
    { id: "a", parentId: null, name: "前端", count: 1, position: 0 },
    { id: "b", parentId: "a", name: "性能", count: 1, position: 0 },
  ];
  const base: Bookmark = {
    id: "1", url: "term://1", externalId: "cls", folderId: null, summary: raw.summary, note: raw.prompt,
    kind: "term", title: "CLS", tags: ["跳动"], meta: { caution: "注意" },
    siteName: null, faviconUrl: null, coverUrl: null, createdAt: "", updatedAt: "",
  };
  const md = exportTermsMarkdown([base, { ...base, folderId: "b", title: "LCP" }], folders);
  expect(md).toMatch(/## 前端 \/ 性能[\s\S]*LCP[\s\S]*## 未分类[\s\S]*CLS/);
  expect(md).toContain("注意事项：注意");
  const result = parseTermImportInput(md);
  expect(result.errors).toEqual([]);
  expect(result.items.map(item => item.folderPath)).toEqual([["前端", "性能"], []]);
});
