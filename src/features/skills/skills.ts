import * as cheerio from "cheerio";
import { isSafeGithubRepository, isSafeSkillId, isSafeSkillUrl, isSafeSource } from "@/lib/skill-url";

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
  const payload = data as {
    skills?: {
      id?: unknown;
      source?: unknown;
      skillId?: unknown;
      name?: unknown;
      installs?: unknown;
    }[];
  };

  const skills = Array.isArray(payload.skills) ? payload.skills : [];
  return skills
    .filter(
      (skill) =>
        typeof skill.id === "string" &&
        typeof skill.source === "string" &&
        typeof skill.skillId === "string" &&
        typeof skill.name === "string" &&
        isSafeSource(skill.source) &&
        isSafeSkillId(skill.skillId),
    )
    .map((skill) => ({
      id: skill.id as string,
      source: skill.source as string,
      skillId: skill.skillId as string,
      name: skill.name as string,
      installs: typeof skill.installs === "number" ? skill.installs : 0,
    }));
}

function findLabel($: cheerio.CheerioAPI, label: string): cheerio.Cheerio<never> | null {
  let found: cheerio.Cheerio<never> | null = null;
  $(".font-mono").each((_, element) => {
    if (found) return;
    const node = $(element);
    if (node.text().replace(/\s+/g, " ").trim() === label) {
      found = node as unknown as cheerio.Cheerio<never>;
    }
  });
  return found;
}

function labelValue($: cheerio.CheerioAPI, label: string): string | null {
  const node = findLabel($, label);
  if (!node) return null;
  const value = node.next().text().replace(/\s+/g, " ").trim();
  return value || null;
}

function labelLink($: cheerio.CheerioAPI, label: string): string | null {
  const node = findLabel($, label);
  if (!node) return null;
  const next = node.next();
  const link = next.is("a") ? next : next.find("a").first();
  return link.attr("href") ?? null;
}

function parseInstalls(value: string | null): number | null {
  if (!value) return null;
  const match = value.match(/^([\d.]+)\s*([KMB])?/i);
  if (!match) return null;
  const base = Number.parseFloat(match[1]);
  if (!Number.isFinite(base)) return null;
  const unit = match[2]?.toUpperCase();
  const multiplier =
    unit === "K" ? 1_000 : unit === "M" ? 1_000_000 : unit === "B" ? 1_000_000_000 : 1;
  return Math.round(base * multiplier);
}

export function parseSkillDetail(html: string, source: string, skillId: string): SkillDetail {
  const $ = cheerio.load(html);
  const detailUrl = `${SKILLS_BASE}/${source}/${skillId}`;

  let ld: Record<string, unknown> = {};
  $('script[type="application/ld+json"]').each((_, element) => {
    try {
      const parsed = JSON.parse($(element).text()) as Record<string, unknown>;
      if (parsed["@type"] === "SoftwareApplication") ld = parsed;
    } catch {
      // 忽略损坏的 JSON-LD
    }
  });

  const interaction = ld.interactionStatistic as { userInteractionCount?: unknown } | undefined;
  const ldInstalls =
    typeof interaction?.userInteractionCount === "number" ? interaction.userInteractionCount : null;

  const installs = ldInstalls ?? parseInstalls(labelValue($, "Installs"));
  const repositoryLabel = labelLink($, "Repository");
  const repository = repositoryLabel && isSafeGithubRepository(repositoryLabel) ? repositoryLabel : null;

  let installCommand: string | null = null;
  $("code").each((_, element) => {
    if (installCommand) return;
    const text = $(element).text().replace(/\s+/g, " ").trim();
    const match = text.match(/^(?:\$\s*)?(npx skills add \S+(?: --skill \S+)?)/);
    if (match) installCommand = match[1];
  });
  if (!installCommand) {
    const match = $.root().text().match(/npx skills add \S+(?: --skill \S+)?/);
    installCommand = match?.[0] ?? null;
  }

  const summary =
    (typeof ld.description === "string" ? ld.description : null) ?? labelValue($, "Summary");

  return {
    source,
    skillId,
    name: typeof ld.name === "string" && ld.name ? ld.name : skillId,
    summary,
    installCommand,
    installs,
    stars: labelValue($, "GitHub Stars")?.slice(0, 40) ?? null,
    firstSeen: labelValue($, "First Seen")?.slice(0, 40) ?? null,
    repository,
    skillMd: (findLabel($, "SKILL.md")?.next().text().trim() || null)?.slice(0, 200_000) ?? null,
    detailUrl,
    partial: false,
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
