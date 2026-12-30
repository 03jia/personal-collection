"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireWritableUser } from "@/server/auth/session";
import {
  type Bookmark,
  listBookmarkProjection,
  createBookmark,
  deleteBookmarks,
  findBookmarkByUrl,
  importBookmarks,
  moveBookmarks,
  updateBookmark,
} from "@/server/db/bookmarks";
import {
  createFolder,
  deleteFolder,
  folderBelongsTo,
  renameFolder,
} from "@/server/db/folders";
import { isHttpUrl, normalizeUrl } from "@/lib/validation";
import { collectionKindMeta, isCollectionKind, type CollectionKind } from "@/lib/kinds";
import { guard, isFolderNameTaken, type Failure } from "@/features/collection/action-guard";
import { editConflict, originalOrganization } from "@/features/collection/bookmark-edit";

export type ActionResult<T = undefined> =
  | ({ ok: true } & (T extends undefined ? object : T))
  | Failure;

const tagsSchema = z.array(z.string().trim().min(1).max(20)).max(8).default([]);
const folderIdSchema = z.string().uuid().nullable().default(null);
const noteSchema = z.string().trim().max(2000).default("");
const optionalHttpUrl = z
  .string()
  .max(2000)
  .refine(isHttpUrl, "链接需为 http/https 地址")
  .nullable()
  .default(null);
const idSchema = z.string().uuid();

const saveSchema = z.object({
  url: z.string().min(1).max(2000),
  title: z.string().trim().min(1).max(200),
  summary: z.string().trim().max(500).nullable().default(null),
  note: noteSchema,
  folderId: folderIdSchema,
  tags: tagsSchema,
  siteName: z.string().trim().max(80).nullable().default(null),
  faviconUrl: optionalHttpUrl,
  coverUrl: optionalHttpUrl,
});

const editSchema = saveSchema.extend({
  original: originalOrganization.extend({
    title: z.string().max(200),
    summary: z.string().max(500).nullable(),
    siteName: z.string().max(80).nullable().optional(),
    faviconUrl: z.string().max(2000).nullable().optional(),
    coverUrl: z.string().max(2000).nullable().optional(),
  }).optional(),
});

function revalidateCollection(kind: CollectionKind) {
  revalidatePath(collectionKindMeta[kind].route);
}

const run = <T,>(fn: () => Promise<T>) => guard(fn, { scope: "sites" });

export async function createBookmarkAction(expectedUserId: string, input: unknown): Promise<ActionResult<{ id: string; bookmark: Bookmark }>> {
  return run(async () => {
    const user = await requireWritableUser(expectedUserId);
    const parsed = saveSchema.safeParse(input);
    if (!parsed.success) return { ok: false as const, message: "填写内容不完整" };

    const normalized = normalizeUrl(parsed.data.url);
    if (!normalized) return { ok: false as const, message: "链接格式不正确" };
    if (normalized.length > 2000) return { ok: false as const, message: "链接过长，请精简后再收藏" };

    const existing = await findBookmarkByUrl(user.id, "site", normalized);
    if (existing) {
      return { ok: false as const, message: "这个链接已经收藏过了", id: existing.id };
    }

    if (parsed.data.folderId && !(await folderBelongsTo(user.id, "site", parsed.data.folderId))) {
      return { ok: false as const, message: "文件夹不存在" };
    }

    const bookmark = await createBookmark({
      userId: user.id,
      kind: "site",
      externalId: null,
      folderId: parsed.data.folderId,
      url: normalized,
      title: parsed.data.title,
      summary: parsed.data.summary,
      note: parsed.data.note || null,
      tags: parsed.data.tags,
      siteName: parsed.data.siteName,
      faviconUrl: parsed.data.faviconUrl,
      coverUrl: parsed.data.coverUrl,
      meta: {},
    });

    revalidateCollection("site");
    return { ok: true as const, id: bookmark.id, bookmark: listBookmarkProjection(bookmark) };
  });
}

export async function updateBookmarkAction(
  expectedUserId: string,
  id: string,
  input: unknown,
): Promise<ActionResult<{ bookmark: Bookmark }>> {
  return run(async () => {
    const user = await requireWritableUser(expectedUserId);
    if (!idSchema.safeParse(id).success) return { ok: false as const, message: "条目不存在" };
    const parsed = editSchema.safeParse(input);
    if (!parsed.success) return { ok: false as const, message: "填写内容不完整" };

    if (parsed.data.folderId && !(await folderBelongsTo(user.id, "site", parsed.data.folderId))) {
      return { ok: false as const, message: "文件夹不存在" };
    }

    const updated = await updateBookmark(user.id, "site", id, {
      original: parsed.data.original,
      folderId: parsed.data.folderId,
      title: parsed.data.title,
      summary: parsed.data.summary,
      note: parsed.data.note || null,
      tags: parsed.data.tags,
      siteName: parsed.data.siteName,
      faviconUrl: parsed.data.faviconUrl,
      coverUrl: parsed.data.coverUrl,
    });
    if (!updated) return parsed.data.original ? editConflict : { ok: false as const, message: "条目不存在" };

    revalidateCollection("site");
    return { ok: true as const, bookmark: listBookmarkProjection(updated) };
  });
}

export async function deleteBookmarksAction(
  expectedUserId: string,
  kind: CollectionKind,
  ids: string[],
): Promise<ActionResult> {
  return run(async () => {
    const user = await requireWritableUser(expectedUserId);
    if (!isCollectionKind(kind)) {
      return { ok: false as const, message: "收藏类型不正确" };
    }
    const parsed = z.array(z.string().uuid()).min(1).max(500).safeParse(ids);
    if (!parsed.success) return { ok: false as const, message: "请选择要删除的条目" };

    await deleteBookmarks(user.id, kind, parsed.data);
    revalidateCollection(kind);
    return { ok: true as const };
  });
}

export async function moveBookmarksAction(
  expectedUserId: string,
  kind: CollectionKind,
  ids: string[],
  folderId: string | null,
): Promise<ActionResult<{ moved: number }>> {
  return run(async () => {
    const user = await requireWritableUser(expectedUserId);
    if (!isCollectionKind(kind)) {
      return { ok: false as const, message: "收藏类型不正确" };
    }
    const parsed = z.array(z.string().uuid()).min(1).max(500).safeParse(ids);
    if (!parsed.success) return { ok: false as const, message: "请选择要移动的条目" };
    if (folderId && !(await folderBelongsTo(user.id, kind, folderId))) {
      return { ok: false as const, message: "文件夹不存在" };
    }

    const moved = await moveBookmarks(user.id, kind, parsed.data, folderId);
    revalidateCollection(kind);
    return { ok: true as const, moved };
  });
}

export async function createFolderAction(
  expectedUserId: string,
  kind: CollectionKind,
  rawName: string,
  parentId: string | null,
): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const user = await requireWritableUser(expectedUserId);
    if (!isCollectionKind(kind)) {
      return { ok: false as const, message: "收藏类型不正确" };
    }
    const parsed = z.string().trim().min(1).max(24).safeParse(rawName);
    if (!parsed.success) return { ok: false as const, message: "文件夹名称需为 1–24 个字符" };
    if (parentId && !z.string().uuid().safeParse(parentId).success) {
      return { ok: false as const, message: "父文件夹不存在" };
    }

    const id = await createFolder(user.id, kind, parsed.data, parentId);
    revalidateCollection(kind);
    return { ok: true as const, id };
  });
}

const folderConflict = { ok: false, message: "文件夹已在其他地方改名或删除，请刷新后核对。" } as const;
const originalFolderName = z.string().min(1).max(24);

export async function renameFolderAction(
  expectedUserId: string, kind: CollectionKind, id: string, originalName: string, rawName: string,
): Promise<ActionResult> {
  return run(async () => {
    const user = await requireWritableUser(expectedUserId);
    if (!isCollectionKind(kind) || !idSchema.safeParse(id).success || !originalFolderName.safeParse(originalName).success) return folderConflict;
    const parsed = z.string().trim().min(1).max(24).safeParse(rawName);
    if (!parsed.success) return { ok: false as const, message: "文件夹名称需为 1–24 个字符" };

    if (!(await renameFolder(user.id, kind, id, originalName, parsed.data))) return folderConflict;
    revalidateCollection(kind);
    return { ok: true as const };
  });
}

export async function deleteFolderAction(
  expectedUserId: string, kind: CollectionKind, id: string, originalName: string,
): Promise<ActionResult> {
  return run(async () => {
    const user = await requireWritableUser(expectedUserId);
    if (!isCollectionKind(kind) || !idSchema.safeParse(id).success || !originalFolderName.safeParse(originalName).success) return folderConflict;
    if (!(await deleteFolder(user.id, kind, id, originalName))) return folderConflict;
    revalidateCollection(kind);
    return { ok: true as const };
  });
}

const optionalImportUrl = z
  .string()
  .max(2000)
  .refine(isHttpUrl, "链接需为 http/https 地址")
  .nullable()
  .optional();

const importEntrySchema = z.object({
  folderPath: z.array(z.string().trim().min(1).max(24)).max(8),
  title: z.string().trim().min(1).max(200),
  url: z.string().min(1).max(2000),
  summary: z.string().trim().max(500).nullable().optional(),
  siteName: z.string().trim().max(80).nullable().optional(),
  faviconUrl: optionalImportUrl,
  coverUrl: optionalImportUrl,
});

export async function importBookmarksAction(
  expectedUserId: string,
  rawEntries: unknown,
): Promise<ActionResult<{ created: number; skipped: number; foldersCreated: number }>> {
  return run(async () => {
    const user = await requireWritableUser(expectedUserId);
    const parsed = z.array(importEntrySchema).min(1).max(200).safeParse(rawEntries);
    if (!parsed.success) return { ok: false as const, message: "导入内容不完整" };

    const entries: {
      folderPath: string[];
      title: string;
      url: string;
      summary?: string | null;
      siteName?: string | null;
      faviconUrl?: string | null;
      coverUrl?: string | null;
    }[] = [];
    for (const entry of parsed.data) {
      const normalized = normalizeUrl(entry.url);
      if (!normalized || normalized.length > 2000) continue;
      entries.push({
        folderPath: entry.folderPath.map((name) => name.trim().slice(0, 24) || "未命名文件夹"),
        title: entry.title.trim().slice(0, 200) || new URL(normalized).hostname,
        url: normalized,
        summary: entry.summary ?? null,
        siteName: entry.siteName ?? null,
        faviconUrl: entry.faviconUrl ?? null,
        coverUrl: entry.coverUrl ?? null,
      });
    }
    if (entries.length === 0) return { ok: false as const, message: "没有有效的链接" };

    let result;
    try {
      result = await importBookmarks({ userId: user.id, kind: "site", entries });
    } catch (error) {
      if (!isFolderNameTaken(error)) throw error;
      // 并发导入时另一个事务可能先建好根级同名文件夹；整个事务已回滚，重跑会复用已有文件夹。
      result = await importBookmarks({ userId: user.id, kind: "site", entries });
    }
    if (result.created > 0 || result.foldersCreated > 0) revalidateCollection("site");
    return { ok: true as const, ...result };
  });
}
