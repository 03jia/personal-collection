import { attribute, elements, nextElement, parseHtml, textOf, type HtmlElement } from "@/server/html";
import { z } from "zod";
import { isSafeGithubRepository, isSafeSkillId, isSafeSkillUrl, isSafeSource, skillInstallCommand } from "@/lib/skill-url";

const SKILLS_BASE = "https://www.skills.sh";
const GITHUB_RAW_BASE = "https://raw.githubusercontent.com";
const REQUEST_TIMEOUT_MS = 10000;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const CACHE_TTL_MS = 5 * 60 * 1000;
const CACHE_LIMIT = 50;
const USER_AGENT = "PersonalCollection/0.1";

export { isSafeSkillId, isSafeSkillUrl, isSafeSource };

async function readLimitedText(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let received = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > MAX_RESPONSE_BYTES) {
      await reader.cancel();
      throw new SkillsError("上游响应过大");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8").decode(bytes);
}

export type SkillSearchResult = {
  id: string;
  source: string;
  skillId: string;
  name: string;
  installs: number;
};

export type SkillDetail = {
  source: string;
  skillId: string;
  name: string;
  summary: string | null;
  installCommand: string | null;
  installs: number | null;
  stars: string | null;
  firstSeen: string | null;
  repository: string | null;
  skillMd: string | null;
  detailUrl: string;
  partial: boolean;
};

export class SkillsError extends Error {}

const searchItem = z.object({
  id: z.string().min(1),
  source: z.string().max(120).refine(isSafeSource),
  skillId: z.string().max(120).refine(isSafeSkillId),
  name: z.string().trim().min(1).transform((name) => name.slice(0, 200).toWellFormed()),
  installs: z.number().int().nonnegative().catch(0),
});

export async function searchSkills(query: string): Promise<SkillSearchResult[]> {
  const keyword = query.trim();
  if (!keyword) return [];

  const url = new URL("/api/search", SKILLS_BASE);
  url.searchParams.set("q", keyword);
  url.searchParams.set("limit", "100");

  let response: Response;
  try {
    response = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: { accept: "application/json", "user-agent": USER_AGENT },
    });
  } catch {
    throw new SkillsError("skills.sh 暂不可用，可稍后重试");
  }
  if (!response.ok) throw new SkillsError("skills.sh 暂不可用，可稍后重试");

  let data: unknown;
  try {
    data = JSON.parse(await readLimitedText(response));
  } catch {
    throw new SkillsError("skills.sh 暂不可用，可稍后重试");
  }
  const payload = z.object({ skills: z.array(z.unknown()) }).safeParse(data);
  if (!payload.success) throw new SkillsError("skills.sh 暂不可用，可稍后重试");

  const results: SkillSearchResult[] = [];
  for (const entry of payload.data.skills.slice(0, 100)) {
    const skill = searchItem.safeParse(entry);
    if (skill.success) results.push(skill.data);
  }
  return results;
}

function skillFields(nodes: HtmlElement[]) {
  const fields = new Map<string, HtmlElement>();
  const labels = new Set(["Installs", "Repository", "Summary", "SKILL.md", "GitHub Stars", "First Seen"]);
  for (const node of nodes) {
    if (!attribute(node, "class")?.split(/\s+/).includes("font-mono")) continue;
    const label = textOf(node).replace(/\s+/g, " ").trim();
    if (!labels.has(label) || fields.has(label)) continue;
    const value = nextElement(node);
    if (value) fields.set(label, value);
    if (fields.size === labels.size) break;
  }
  return fields;
}

function parseInstalls(value: string | null): number | null {
  if (!value) return null;
  const match = value.replace(/,(?=\d{3}\b)/g, "").match(/^([\d.]+)\s*([KMB])?/i);
  if (!match) return null;
  const base = Number.parseFloat(match[1]);
  if (!Number.isFinite(base)) return null;
  const unit = match[2]?.toUpperCase();
  const multiplier =
    unit === "K" ? 1_000 : unit === "M" ? 1_000_000 : unit === "B" ? 1_000_000_000 : 1;
  const count = Math.round(base * multiplier);
  return Number.isSafeInteger(count) ? count : null;
}

export function parseSkillDetail(html: string, source: string, skillId: string): SkillDetail {
  const document = parseHtml(html);
  const nodes = elements(document);
  const fields = skillFields(nodes);
  const labelValue = (label: string) => textOf(fields.get(label)).replace(/\s+/g, " ").trim() || null;
  const detailUrl = `${SKILLS_BASE}/${source}/${skillId}`;

  let ld: Record<string, unknown> = {};
  for (const element of nodes) {
    if (element.tagName !== "script" || attribute(element, "type")?.toLowerCase() !== "application/ld+json") continue;
    try {
      const parsed = JSON.parse(textOf(element)) as Record<string, unknown>;
      if (parsed?.["@type"] === "SoftwareApplication") ld = parsed;
    } catch {
      // 忽略损坏的 JSON-LD
    }
  }

  const interaction = ld.interactionStatistic as { userInteractionCount?: unknown } | undefined;
  const count = interaction?.userInteractionCount;
  const ldInstalls = typeof count === "number" && Number.isSafeInteger(count) && count >= 0 ? count : null;

  const installs = ldInstalls ?? parseInstalls(labelValue("Installs"));
  const repo = fields.get("Repository");
  const link = repo && repo.tagName !== "a" ? elements(repo).find(node => node.tagName === "a") : repo;
  const repositoryLabel = attribute(link, "href");
  const repository = repositoryLabel && repositoryLabel.length <= 500 && isSafeGithubRepository(repositoryLabel)
    ? repositoryLabel : null;

  let installCommand: string | null = null;
  for (const element of nodes) {
    if (element.tagName !== "code") continue;
    const text = textOf(element).trim().replace(/^\$[ \t]*/, "").replace(/[ \t]+/g, " ");
    installCommand = skillInstallCommand(text, source, skillId);
    if (installCommand) break;
  }
  if (!installCommand) {
    const lines = textOf(document, new Set(["script", "style", "code", "noscript"])).split(/\r?\n/);
    for (const line of lines) {
      const start = line.indexOf("npx skills add ");
      if (start === -1) continue;
      installCommand = skillInstallCommand(line.slice(start).trim(), source, skillId);
      if (installCommand) break;
    }
  }

  const name = typeof ld.name === "string" ? ld.name.trim().slice(0, 200).toWellFormed() : "";
  const description = typeof ld.description === "string" ? ld.description.trim() : "";
  const summary = (description || labelValue("Summary"))?.slice(0, 5000).toWellFormed() ?? null;
  const skillMd = textOf(fields.get("SKILL.md")).trim().slice(0, 200_000).toWellFormed() || null;

  return {
    source,
    skillId,
    name: name || skillId,
    summary,
    installCommand,
    installs,
    stars: labelValue("GitHub Stars")?.slice(0, 40) ?? null,
    firstSeen: labelValue("First Seen")?.slice(0, 40) ?? null,
    repository,
    skillMd,
    detailUrl,
    // A maintenance or challenge page may still arrive with HTTP 200.
    partial: !name && !summary && !repository && !installCommand && !skillMd && installs === null,
  };
}

async function fetchSkillMarkdown(source: string, skillId: string): Promise<string | null> {
  const url = `${GITHUB_RAW_BASE}/${source}/main/skills/${skillId}/SKILL.md`;
  try {
    const response = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: { accept: "text/plain", "user-agent": USER_AGENT },
    });
    if (!response.ok) return null;
    const text = await readLimitedText(response);
    return text.trim().slice(0, 200_000) || null;
  } catch {
    return null;
  }
}

type CacheEntry = { detail: SkillDetail; at: number };

const cache = new Map<string, CacheEntry>();

function readCache(key: string): SkillDetail | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  cache.delete(key);
  cache.set(key, entry);
  return entry.detail;
}

function writeCache(key: string, detail: SkillDetail): void {
  if (detail.partial) return;
  cache.delete(key);
  cache.set(key, { detail, at: Date.now() });
  while (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

export async function fetchSkillDetail(
  source: string,
  skillId: string,
  options?: { force?: boolean },
): Promise<SkillDetail> {
  if (!isSafeSource(source) || !isSafeSkillId(skillId)) {
    throw new SkillsError("技能标识不合法");
  }

  const key = `${source}/${skillId}`;
  if (!options?.force) {
    const cached = readCache(key);
    if (cached) return cached;
  }

  const detail = await loadSkillDetail(source, skillId);
  writeCache(key, detail);
  return detail;
}

async function loadSkillDetail(source: string, skillId: string): Promise<SkillDetail> {
  const detailUrl = `${SKILLS_BASE}/${source}/${skillId}`;
  const markdownPromise = fetchSkillMarkdown(source, skillId);

  let html: string;
  try {
    const response = await fetch(detailUrl, {
      redirect: "error",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: { accept: "text/html", "user-agent": USER_AGENT },
    });
    if (!response.ok) throw new Error(String(response.status));
    html = await readLimitedText(response);
  } catch {
    return {
      source,
      skillId,
      name: skillId,
      summary: null,
      installCommand: null,
      installs: null,
      stars: null,
      firstSeen: null,
      repository: null,
      skillMd: await markdownPromise,
      detailUrl,
      partial: true,
    };
  }

  const detail = parseSkillDetail(html, source, skillId);
  const markdown = await markdownPromise;
  if (markdown) detail.skillMd = markdown;
  return detail;
}
