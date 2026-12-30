"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireWritableUser } from "@/server/auth/session";
import { consumeFetchQuota, FETCH_QUOTA_MESSAGE } from "@/server/auth/rate-limit";
import {
  type Bookmark,
  listBookmarkProjection,
  createBookmark,
  findBookmarkByExternalId,
  getBookmark,
  refreshSkillMetadata,
  updateBookmark,
} from "@/server/db/bookmarks";
import { folderBelongsTo } from "@/server/db/folders";
import { skillMetaSchema, type SkillMeta } from "@/lib/skill-meta";
import { isSafeGithubRepository, skillInstallCommand } from "@/lib/skill-url";
import { guard, type Failure } from "@/features/collection/action-guard";
import { editConflict, originalOrganization } from "@/features/collection/bookmark-edit";
import {
  fetchSkillDetail,
  isSafeSkillId,
  isSafeSkillUrl,
  isSafeSource,
  SkillsError,
  type SkillDetail,
} from "./skills";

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

const organizeSchema = z.object({
  folderId: z.string().uuid().nullable(),
  tagNames: tagsSchema,
  note: z.string().trim().max(2000).default(""),
  original: originalOrganization.extend({ id: z.string().uuid() }).optional(),
});

const saveSchema = organizeSchema.extend({
  detail: detailSchema,
  original: organizeSchema.shape.original.nullable(),
});

function revalidateSkills() {
  revalidatePath("/ai/skills");
}

function buildMeta(detail: SkillDetail, previous?: SkillMeta): SkillMeta {
  return skillMetaSchema.parse({
    source: detail.source,
    skillId: detail.skillId,
    repository: detail.repository ?? previous?.repository,
    installCommand: detail.installCommand ?? previous?.installCommand,
    installs: detail.installs ?? previous?.installs,
    stars: detail.stars ?? previous?.stars,
    firstSeen: detail.firstSeen ?? previous?.firstSeen,
    summary: detail.summary ?? previous?.summary,
    skillMd: detail.skillMd ?? previous?.skillMd,
    detailUrl: detail.detailUrl,
    snapshotAt: new Date().toISOString(),
    partial: detail.partial || undefined,
  });
}

const run = <T,>(fn: () => Promise<T>) => guard(fn, { scope: "skills" });

export async function saveSkillAction(
  expectedUserId: string,
  input: unknown,
): Promise<{ ok: true; id: string; created: boolean; bookmark: Bookmark } | Failure> {
  return run(async () => {
    const user = await requireWritableUser(expectedUserId);
    const parsed = saveSchema.safeParse(input);
    if (!parsed.success) return { ok: false as const, message: "保存内容不完整" };

    const detail = parsed.data.detail;
    if (!isSafeSource(detail.source) || !isSafeSkillId(detail.skillId)) {
      return { ok: false as const, message: "技能标识不合法" };
    }
    if (detail.installCommand && !skillInstallCommand(detail.installCommand, detail.source, detail.skillId)) {
      return { ok: false as const, message: "安装命令与技能不匹配，请刷新详情后重试" };
    }
    const expectedDetailUrl = `https://www.skills.sh/${detail.source}/${detail.skillId}`;
    if (detail.detailUrl !== expectedDetailUrl) {
      return { ok: false as const, message: "详情链接不合法" };
    }
    if (parsed.data.folderId && !(await folderBelongsTo(user.id, "skill", parsed.data.folderId))) {
      return { ok: false as const, message: "文件夹不存在" };
    }

    const externalId = `${detail.source}/${detail.skillId}`;
    const existing = await findBookmarkByExternalId(user.id, "skill", externalId);
    const { original } = parsed.data;
    if (original !== undefined && original?.id !== existing?.id) return editConflict;

    if (existing) {
      const previous = skillMetaSchema.safeParse(existing.meta);
      // A fallback contains the identifier as its title and empty fields. Only save the user's edits.
      const updated = await updateBookmark(user.id, "skill", existing.id, {
        original: original ?? undefined,
        folderId: parsed.data.folderId,
        note: parsed.data.note || null,
        tags: parsed.data.tagNames,
        ...(!detail.partial && {
          title: detail.name,
          summary: detail.summary ?? existing.summary,
          meta: buildMeta(detail, previous.data),
        }),
      });
      if (!updated) return original ? editConflict : { ok: false as const, message: "条目不存在" };
      revalidateSkills();
      return { ok: true as const, id: existing.id, created: false, bookmark: listBookmarkProjection(updated) };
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
      meta: buildMeta(detail),
    });

    revalidateSkills();
    return { ok: true as const, id: bookmark.id, created: true, bookmark: listBookmarkProjection(bookmark) };
  });
}

export async function updateSavedSkillAction(expectedUserId: string, id: string, input: unknown): Promise<{ ok: true; bookmark: Bookmark } | Failure> {
  return run(async () => {
    const user = await requireWritableUser(expectedUserId);
    if (!z.string().uuid().safeParse(id).success) {
      return { ok: false as const, message: "条目不存在" };
    }
    const parsed = organizeSchema.safeParse(input);
    if (!parsed.success) return { ok: false as const, message: "保存内容不完整" };

    const { folderId, tagNames, note, original } = parsed.data;
    if (original && original.id !== id) return editConflict;
    if (folderId && !(await folderBelongsTo(user.id, "skill", folderId))) {
      return { ok: false as const, message: "文件夹不存在" };
    }

    const updated = await updateBookmark(user.id, "skill", id, {
      original,
      folderId,
      note: note || null,
      tags: tagNames,
    });
    if (!updated) return original ? editConflict : { ok: false as const, message: "条目不存在" };

    revalidateSkills();
    return { ok: true as const, bookmark: listBookmarkProjection(updated) };
  });
}

export async function refreshSkillAction(expectedUserId: string, id: string): Promise<{ ok: true; bookmark: Bookmark } | Failure> {
  return run(async () => {
    const user = await requireWritableUser(expectedUserId);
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

    if (detail.partial) return { ok: false as const, message: "详情读取不完整，已保留原快照，请稍后重试" };
    const updated = await refreshSkillMetadata(user.id, id, {
      title: detail.name || item.title,
      summary: detail.summary ?? item.summary,
      meta: buildMeta(detail, meta.data),
    });
    if (!updated) return { ok: false as const, message: "条目不存在" };

    revalidateSkills();
    return { ok: true as const, bookmark: listBookmarkProjection(updated) };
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

  if (detail.partial) return false;
  const updated = await refreshSkillMetadata(userId, id, {
    title: detail.name || item.title,
    summary: detail.summary ?? item.summary,
    meta: buildMeta(detail, meta.data),
  });
  return Boolean(updated);
}

export async function refreshSkillsAction(
  expectedUserId: string,
  ids: string[],
): Promise<{ ok: true; updated: number; failed: number } | Failure> {
  return run(async () => {
    const user = await requireWritableUser(expectedUserId);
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
