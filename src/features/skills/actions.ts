"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { consumeFetchQuota, FETCH_QUOTA_MESSAGE } from "@/server/auth/rate-limit";
import {
  createBookmark,
  findBookmarkByExternalId,
  folderBelongsTo,
  getBookmark,
  updateBookmark,
} from "@/server/db/bookmarks";
import { skillMetaSchema, type SkillMeta } from "@/lib/kinds";
import { isSafeGithubRepository } from "@/lib/skill-url";
import {
  fetchSkillDetail,
  isSafeSkillId,
  isSafeSkillUrl,
  isSafeSource,
  searchSkills,
  SkillsError,
  type SkillDetail,
  type SkillSearchResult,
} from "./skills";

type Failure = { ok: false; message: string };

const tagsSchema = z.array(z.string().trim().min(1).max(20)).max(8).default([]);

const detailSchema = z.object({
  source: z.string().min(1).max(120),
  skillId: z.string().min(1).max(120),
  name: z.string().trim().min(1).max(200),
  summary: z.string().max(5000).nullable(),
  installCommand: z.string().max(500).nullable(),
  installs: z.number().int().nonnegative().nullable(),
  stars: z.string().max(40).nullable(),
  firstSeen: z.string().max(40).nullable(),
  repository: z.string().max(500).refine(isSafeGithubRepository, "仓库链接不合法").nullable(),
  skillMd: z.string().max(200_000).nullable(),
  detailUrl: z.string().max(500).refine(isSafeSkillUrl, "详情链接不合法"),
  partial: z.boolean(),
});

const saveSchema = z.object({
  detail: detailSchema,
  folderId: z.string().uuid().nullable(),
  tagNames: tagsSchema,
  note: z.string().trim().max(2000).default(""),
});

function revalidateSkills() {
  revalidatePath("/skills");
}

function buildMeta(detail: SkillDetail): SkillMeta {
  return skillMetaSchema.parse({
    source: detail.source,
    skillId: detail.skillId,
    repository: detail.repository ?? undefined,
    installCommand: detail.installCommand ?? undefined,
    installs: detail.installs ?? undefined,
    stars: detail.stars ?? undefined,
    firstSeen: detail.firstSeen ?? undefined,
    summary: detail.summary ?? undefined,
    skillMd: detail.skillMd ?? undefined,
    detailUrl: detail.detailUrl,
    snapshotAt: new Date().toISOString(),
    partial: detail.partial || undefined,
  });
}

async function guard<T>(run: () => Promise<T>): Promise<T | Failure> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") {
      return { ok: false, message: "登录状态已失效，请重新登录" };
    }
    if (
      error instanceof Error &&
      (error.message.includes("folders_user_kind_parent_name_unique") ||
        error.message === "FOLDER_NAME_TAKEN")
    ) {
      return { ok: false, message: "已存在同名文件夹" };
    }
    return { ok: false, message: "操作失败，请稍后重试" };
  }
}

export async function searchSkillsAction(
  query: string,
): Promise<{ ok: true; results: SkillSearchResult[] } | Failure> {
  return guard(async () => {
    const user = await requireUser();
    const parsed = z.string().trim().min(2).max(80).safeParse(query);
    if (!parsed.success) return { ok: false as const, message: "请输入至少 2 个字符" };
    if (!(await consumeFetchQuota(user.id))) {
      return { ok: false as const, message: FETCH_QUOTA_MESSAGE };
    }

    try {
      return { ok: true as const, results: await searchSkills(parsed.data) };
    } catch (error) {
      return {
        ok: false as const,
        message: error instanceof SkillsError ? error.message : "skills.sh 暂不可用，可稍后重试",
      };
    }
  });
}

export async function loadSkillDetailAction(
  source: string,
  skillId: string,
  options?: { force?: boolean },
): Promise<{ ok: true; detail: SkillDetail } | Failure> {
  return guard(async () => {
    const user = await requireUser();
    if (!isSafeSource(source) || !isSafeSkillId(skillId)) {
      return { ok: false as const, message: "技能标识不合法" };
    }
    if (!(await consumeFetchQuota(user.id))) {
      return { ok: false as const, message: FETCH_QUOTA_MESSAGE };
    }
    try {
      return { ok: true as const, detail: await fetchSkillDetail(source, skillId, options) };
    } catch (error) {
      return {
        ok: false as const,
        message: error instanceof SkillsError ? error.message : "详情读取失败，可稍后重试",
      };
    }
  });
}

export async function saveSkillAction(
  input: unknown,
): Promise<{ ok: true; id: string; created: boolean } | Failure> {
  return guard(async () => {
    const user = await requireUser();
    const parsed = saveSchema.safeParse(input);
    if (!parsed.success) return { ok: false as const, message: "保存内容不完整" };

    const detail = parsed.data.detail;
    if (!isSafeSource(detail.source) || !isSafeSkillId(detail.skillId)) {
      return { ok: false as const, message: "技能标识不合法" };
    }
    const expectedDetailUrl = `https://www.skills.sh/${detail.source}/${detail.skillId}`;
    if (detail.detailUrl !== expectedDetailUrl) {
      return { ok: false as const, message: "详情链接不合法" };
    }
    if (parsed.data.folderId && !(await folderBelongsTo(user.id, "skill", parsed.data.folderId))) {
      return { ok: false as const, message: "文件夹不存在" };
    }

    const externalId = `${detail.source}/${detail.skillId}`;
    const meta = buildMeta(detail);
    const existing = await findBookmarkByExternalId(user.id, "skill", externalId);

    if (existing) {
      await updateBookmark(user.id, "skill", existing.id, {
        folderId: parsed.data.folderId,
        title: detail.name,
        summary: detail.summary ?? existing.summary,
        note: parsed.data.note || null,
        tags: parsed.data.tagNames,
        meta,
      });
      revalidateSkills();
      return { ok: true as const, id: existing.id, created: false };
    }

    const bookmark = await createBookmark({
      userId: user.id,
      kind: "skill",
      externalId,
      folderId: parsed.data.folderId,
      url: detail.detailUrl,
      title: detail.name,
      summary: detail.summary,
      note: parsed.data.note || null,
      tags: parsed.data.tagNames,
      siteName: "skills.sh",
      faviconUrl: null,
      coverUrl: null,
      meta,
    });

    revalidateSkills();
    return { ok: true as const, id: bookmark.id, created: true };
  });
}

export type SkillSaveState = {
  id: string;
  folderId: string | null;
  tags: string[];
  note: string | null;
} | null;

export async function getSkillSaveStateAction(
  source: string,
  skillId: string,
): Promise<{ ok: true; existing: SkillSaveState } | Failure> {
  return guard(async () => {
    const user = await requireUser();
    if (!isSafeSource(source) || !isSafeSkillId(skillId)) {
      return { ok: true as const, existing: null };
    }
    const item = await findBookmarkByExternalId(user.id, "skill", `${source}/${skillId}`);
    return {
      ok: true as const,
      existing: item
        ? { id: item.id, folderId: item.folderId, tags: item.tags, note: item.note }
        : null,
    };
  });
}

export async function refreshSkillAction(id: string): Promise<{ ok: true } | Failure> {
  return guard(async () => {
    const user = await requireUser();
    if (!z.string().uuid().safeParse(id).success) {
      return { ok: false as const, message: "条目不存在" };
    }

    const item = await getBookmark(user.id, "skill", id);
    if (!item || item.kind !== "skill") {
      return { ok: false as const, message: "条目不存在" };
    }
    if (!(await consumeFetchQuota(user.id))) {
      return { ok: false as const, message: FETCH_QUOTA_MESSAGE };
    }

    const meta = skillMetaSchema.safeParse(item.meta);
    if (
      !meta.success ||
      !isSafeSource(meta.data.source) ||
      !isSafeSkillId(meta.data.skillId) ||
      !isSafeSkillUrl(meta.data.detailUrl)
    ) {
      return { ok: false as const, message: "该条目缺少技能信息" };
    }

    let detail: SkillDetail;
    try {
      detail = await fetchSkillDetail(meta.data.source, meta.data.skillId, { force: true });
    } catch (error) {
      return {
        ok: false as const,
        message: error instanceof SkillsError ? error.message : "刷新失败，可稍后重试",
      };
    }

    await updateBookmark(user.id, "skill", id, {
      folderId: item.folderId,
      title: detail.name || item.title,
      summary: detail.summary ?? item.summary,
      note: item.note,
      tags: item.tags,
      meta: buildMeta({
        ...detail,
        summary: detail.summary ?? meta.data.summary ?? null,
        skillMd: detail.skillMd ?? meta.data.skillMd ?? null,
      }),
    });

    revalidateSkills();
    return { ok: true as const };
  });
}

const REFRESH_CONCURRENCY = 3;
const REFRESH_MAX_ITEMS = 200;

async function refreshOne(userId: string, id: string): Promise<boolean> {
  const item = await getBookmark(userId, "skill", id);
  if (!item || item.kind !== "skill") return false;

  const meta = skillMetaSchema.safeParse(item.meta);
  if (
    !meta.success ||
    !isSafeSource(meta.data.source) ||
    !isSafeSkillId(meta.data.skillId) ||
    !isSafeSkillUrl(meta.data.detailUrl)
  ) {
    return false;
  }

  let detail: SkillDetail;
  try {
    detail = await fetchSkillDetail(meta.data.source, meta.data.skillId, { force: true });
  } catch {
    return false;
  }

  await updateBookmark(userId, "skill", id, {
    folderId: item.folderId,
    title: detail.name || item.title,
    summary: detail.summary ?? item.summary,
    note: item.note,
    tags: item.tags,
    meta: buildMeta({
      ...detail,
      summary: detail.summary ?? meta.data.summary ?? null,
      skillMd: detail.skillMd ?? meta.data.skillMd ?? null,
    }),
  });
  return true;
}

export async function refreshSkillsAction(
  ids: string[],
): Promise<{ ok: true; updated: number; failed: number } | Failure> {
  return guard(async () => {
    const user = await requireUser();
    const parsed = z.array(z.string().uuid()).max(REFRESH_MAX_ITEMS).safeParse(ids);
    if (!parsed.success) return { ok: false as const, message: "请选择要刷新的条目" };

    const unique = [...new Set(parsed.data)];
    if (!(await consumeFetchQuota(user.id, unique.length))) {
      return { ok: false as const, message: FETCH_QUOTA_MESSAGE };
    }
    let updated = 0;
    let failed = 0;

    for (let index = 0; index < unique.length; index += REFRESH_CONCURRENCY) {
      const batch = unique.slice(index, index + REFRESH_CONCURRENCY);
      const results = await Promise.all(batch.map((id) => refreshOne(user.id, id)));
      for (const success of results) {
        if (success) updated += 1;
        else failed += 1;
      }
    }

    if (updated > 0) revalidateSkills();
    return { ok: true as const, updated, failed };
  });
}
