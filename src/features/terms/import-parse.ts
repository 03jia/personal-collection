import { normalizeTermKey, parseTermMeta, termMetaSchema, type TermMeta } from "@/lib/term-meta";
import type { Bookmark, Folder } from "@/server/db/bookmarks";

export const TERM_EXTRACTION_PROMPT = `请从本次对话或下方材料中提炼值得复用的专业术语，帮助非专业开发者从口语描述反查概念，并直接向 AI 提出准确需求。
只输出一个合法 JSON 数组，不要代码围栏、注释或额外说明。每个概念一条，合并重复概念，最多 100 条。没有符合条件的术语时输出 []。固定结构示例：
[{"title":"懒加载","en":"Lazy Loading","domain":"前端/性能优化","summary":"等内容即将进入视口时再加载，减少首屏请求。","prompt":"对首屏以外的图片启用懒加载，预留尺寸并验证滚动加载和首屏指标。","whenToUse":"页面包含大量屏外图片时","caution":"首屏关键图片延迟加载可能拖慢展示","aliases":["打开太慢","图片一次全加载"],"related":["布局偏移"],"example":"","tags":["打开太慢"]}]
title 为中文名（1–80 字），summary 为一句通俗解释（1–300 字），prompt 为可直接执行并验收的指令（1–4000 字），三项必填。英文名或缩写 en 最多 120 字；domain 用 / 分层，最多 8 层，每层最多 24 字。
whenToUse 和 caution 分别描述适用场景和代价，各最多 600 字。aliases 用日常说法或症状词，最多 12 个，每个最多 30 字；related 最多 10 个术语名，每个最多 40 字；tags 最多 8 个口语标签，每个最多 20 字。example 只记录材料中出现的实际案例，最多 800 字。未知信息填空字符串或空数组，不要编造案例或效果数据。`;

export type ParsedTermImport = {
  title: string;
  summary: string;
  note: string;
  tags: string[];
  folderPath: string[];
  meta: TermMeta;
  externalId: string;
};

const keys = {
  title: ["title", "中文名称", "术语", "名称", "术语名"],
  en: ["en", "英文名称", "英文名", "英文"],
  domain: ["domain", "所属领域", "领域", "folderPath"],
  summary: ["summary", "通俗解释", "解释"],
  note: ["prompt", "note", "指令", "AI 指令", "提示词"],
  whenToUse: ["whenToUse", "适用场景", "场景"],
  caution: ["caution", "注意事项", "注意"],
  aliases: ["aliases", "口语别名", "别名"],
  related: ["related", "相关术语"],
  example: ["example", "实践案例", "案例"],
  tags: ["tags", "标签"],
};

type Field = keyof typeof keys;
type Row = Partial<Record<Field, unknown>>;
const fields = new Map<string, Field>();
for (const field of Object.keys(keys) as Field[]) {
  for (const key of keys[field]) fields.set(key.toLowerCase(), field);
}

function fieldName(value: string) {
  return fields.get(value.replaceAll("**", "").trim().toLowerCase());
}

function clean(value: unknown, max: number) {
  if (typeof value !== "string") return "";
  return value.replaceAll("\0", "").trim().slice(0, max).replace(/[\uD800-\uDBFF]$/, "").trimEnd();
}

function list(value: unknown, count: number, length: number, path = false) {
  const parts = typeof value === "string"
    ? value.split(path ? /[/>／＞]/ : /[,，;；、|\n]/)
    : Array.isArray(value) ? value : [];
  const words = parts.map(part => clean(part, length)).filter(Boolean);
  return (path ? words : [...new Set(words)]).slice(0, count);
}

function parseRow(value: unknown, index: number): ParsedTermImport {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`第 ${index} 条应为术语对象`);
  const row: Row = {};
  for (const [key, val] of Object.entries(value)) {
    const field = fieldName(key);
    if (field) row[field] = val;
  }
  const title = clean(row.title, 80);
  const summary = clean(row.summary, 300);
  const note = clean(row.note, 4000);
  const missing = [!title && "术语名称 (title)", !summary && "通俗解释 (summary)", !note && "指令 (prompt 或 note)"].filter(Boolean);
  if (missing.length) throw new Error(`第 ${index} 条缺少${missing.join("、")}`);
  const meta = termMetaSchema.parse({
    en: clean(row.en, 120),
    aliases: list(row.aliases, 12, 30),
    whenToUse: clean(row.whenToUse, 600),
    caution: clean(row.caution, 600),
    related: list(row.related, 10, 40),
    example: clean(row.example, 800),
  });
  return {
    title, summary, note, meta, externalId: normalizeTermKey(title, meta.en),
    tags: list(row.tags, 8, 20), folderPath: list(row.domain, 8, 24, true),
  };
}

function cells(line: string) {
  return line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/)
    .map(cell => cell.trim().replaceAll("\\|", "|").replace(/<br\s*\/?>/gi, "\n"));
}

function markdownRows(raw: string): Row[] {
  const lines = raw.split("\n");
  const divider = lines.findIndex(line => line.includes("|") &&
    cells(line).every(cell => /^:?-{2,}:?$/.test(cell)));
  if (divider > 0) {
    const headers = cells(lines[divider - 1]).map(fieldName);
    return lines.slice(divider + 1).filter(line => line.includes("|")).map(line => {
      const row: Row = {};
      const values = cells(line);
      headers.forEach((key, i) => { if (key) row[key] = values[i]; });
      return row;
    });
  }

  // 速查手册用二级标题分组、三级标题列词条，普通粘贴块直接用二级标题。
  const grouped = lines[0].trim() === "# AI 术语速查手册";
  let domain = "";
  const rows: Row[] = [];
  let row: Row | undefined;
  let current: Field | undefined;
  for (const line of lines) {
    if (grouped && line.startsWith("## ")) {
      domain = line.slice(3).trim();
      if (domain === "未分类") domain = "";
      row = undefined;
      continue;
    }
    const heading = /^#{2,3}\s+(.+)$/.exec(line.trimEnd());
    if (heading) {
      const name = heading[1].match(/^(.+?)\s*[(（]([^()（）]+)[)）]$/);
      row = { domain, title: name?.[1] ?? heading[1], en: name?.[2] };
      rows.push(row);
      current = undefined;
      continue;
    }
    if (!row) continue;
    const pair = /^[-*+]\s+([^:：]+)[:：]\s*(.*)$/.exec(grouped ? line.trimEnd() : line.trim());
    const key = pair && fieldName(pair[1]);
    if (pair && key) {
      current = key;
      row[key] = pair[2].replace(/^\*\*\s*/, "");
    } else if (current && line.trim()) {
      row[current] += "\n" + line.trim();
    }
  }
  return rows;
}

export function parseTermImportInput(raw: string): { items: ParsedTermImport[]; errors: string[] } {
  const source = raw.trim().replace(/^```(?:json|markdown|md)?\s*\n?/i, "").replace(/\s*```$/, "").trim();
  let rows: unknown[];
  try {
    const json = JSON.parse(source);
    if (Array.isArray(json)) rows = json;
    else if (Array.isArray(json?.terms)) rows = json.terms;
    else if (json && typeof json === "object" && Object.keys(json).some(key => fieldName(key) === "title")) rows = [json];
    else return { items: [], errors: ["请提供单条术语、JSON 数组或包含 terms 数组的对象"] };
  } catch {
    rows = markdownRows(source);
    if (!rows.length) return { items: [], errors: ["未识别术语，请检查 JSON 格式、Markdown 二级标题或表格"] };
  }

  const errors: string[] = [];
  const items: ParsedTermImport[] = [];
  if (rows.length > 100) errors.push(`单次最多导入 100 条，当前共 ${rows.length} 条，仅解析前 100 条，请分批导入`);
  if (!rows.length) errors.push("没有可导入的术语");
  rows.slice(0, 100).forEach((row, i) => {
    try {
      items.push(parseRow(row, i + 1));
    } catch (error) {
      errors.push(error instanceof Error ? error.message : `第 ${i + 1} 条格式错误`);
    }
  });
  return { items, errors };
}

export function exportTermsMarkdown(terms: Bookmark[], folders: Folder[]): string {
  const byId = new Map(folders.map(folder => [folder.id, folder]));
  const groups = new Map<string, string[]>();
  for (const term of terms) {
    const path: string[] = [];
    const seen = new Set<string>();
    let folder = term.folderId ? byId.get(term.folderId) : undefined;
    while (folder && !seen.has(folder.id)) {
      seen.add(folder.id);
      path.unshift(folder.name);
      folder = folder.parentId ? byId.get(folder.parentId) : undefined;
    }
    const domain = path.join(" / ");
    const meta = parseTermMeta(term.meta);
    const lines = [
      "### " + term.title + (meta.en ? `（${meta.en}）` : ""),
      "- 通俗解释：" + (term.summary ?? ""),
      "- 指令：" + (term.note ?? "").replaceAll("\n", "\n  "),
      meta.whenToUse && "- 适用场景：" + meta.whenToUse,
      meta.caution && "- 注意事项：" + meta.caution,
      meta.aliases?.length && "- 口语别名：" + meta.aliases.join("、"),
      meta.related?.length && "- 相关术语：" + meta.related.join("、"),
      meta.example && "- 实践案例：" + meta.example,
      term.tags.length && "- 标签：" + term.tags.join("、"),
    ];
    const group = groups.get(domain) ?? [];
    group.push(lines.filter(Boolean).join("\n"));
    groups.set(domain, group);
  }
  const sections = [...groups].sort(([a], [b]) => Number(!a) - Number(!b) || a.localeCompare(b, "zh"));
  return ["# AI 术语速查手册", ...sections.map(([name, blocks]) =>
    ["## " + (name || "未分类"), ...blocks].join("\n\n"),
  )].join("\n\n") + "\n";
}
