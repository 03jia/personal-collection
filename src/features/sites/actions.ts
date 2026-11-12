"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { consumeFetchQuota, FETCH_QUOTA_MESSAGE } from "@/server/auth/rate-limit";
import {
  createBookmark,
  createFolder,
  deleteBookmarks,
  deleteFolder,
  findBookmarkByUrl,
  findExistingUrls,
  folderBelongsTo,
  importBookmarks,
  moveBookmarks,
  renameFolder,
  setArchived,
  updateBookmark,
} from "@/server/db/bookmarks";
import { normalizeUrl, toHttpUrl } from "@/lib/validation";
import { isCollectionKind, type CollectionKind } from "@/lib/kinds";
import { listLocalBookmarkSources, readLocalBookmarks } from "./local-bookmarks";
import { fetchSitePreview, PreviewError } from "./preview";

export type ActionResult<T = undefined> =
  | ({ ok: true } & (T extends undefined ? object : T))
  | { ok: false; message: string };

const tagsSchema = z.array(z.string().trim().min(1).max(20)).max(8).default([]);
const folderIdSchema = z.string().uuid().nullable().default(null);
const noteSchema = z.string().trim().max(2000).default("");

const saveSchema = z.object({
  url: z.string().min(1),
  title: z.string().trim().min(1).max(200),
  summary: z.string().trim().max(500).nullable().default(null),
  note: noteSchema,
  folderId: folderIdSchema,
  tags: tagsSchema,
  siteName: z.string().trim().max(80).nullable().default(null),
  faviconUrl: z.string().url().nullable().default(null),
  coverUrl: z.string().url().nullable().default(null),
  provider: z.string().trim().max(80).nullable().default(null),
  contextWindow: z.number().int().positive().max(10_000_000).nullable().default(null),
  pricing: z.string().trim().max(120).nullable().default(null),
});

function buildMeta(kind: CollectionKind, data: z.infer<typeof saveSchema>) {
  if (kind !== "model") return {};
  const meta: Record<string, unknown> = {};
  if (data.provider) meta.provider = data.provider;
  if (data.contextWindow) meta.contextWindow = data.contextWindow;
  if (data.pricing) meta.pricing = data.pricing;
  return meta;
}

function revalidateCollection() {
  revalidatePath("/sites");
  revalidatePath("/skills");
  revalidatePath("/models");
}

async function guard<T>(run: () => Promise<T>): Promise<T | { ok: false; message: string }> {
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
    console.error("[collection action]", error);
    return { ok: false, message: "操作失败，请稍后重试" };
  }
}

export async function previewSiteAction(rawUrl: string) {
  return guard(async () => {
    const user = await requireUser();
    if (!(await consumeFetchQuota(user.id))) {
      return { ok: false as const, message: FETCH_QUOTA_MESSAGE };
    }
    try {
      const preview = await fetchSitePreview(rawUrl);
      return { ok: true as const, preview };
    } catch (error) {
      return {
        ok: false as const,
        message: error instanceof PreviewError ? error.message : "抓取失败，请手动填写",
      };
    }
  });
}

export async function createBookmarkAction(
  kind: CollectionKind,
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  return guard(async () => {
    const user = await requireUser();
    if (!isCollectionKind(kind)) {
      return { ok: false as const, message: "收藏类型不正确" };
    }
    const parsed = saveSchema.safeParse(input);
    if (!parsed.success) return { ok: false as const, message: "填写内容不完整" };

    const normalized = normalizeUrl(parsed.data.url);
    if (!normalized) return { ok: false as const, message: "链接格式不正确" };

    const existing = await findBookmarkByUrl(user.id, kind, normalized);
    if (existing) {
      return { ok: false as const, message: "这个链接已经收藏过了", id: existing.id };
    }

    if (parsed.data.folderId && !(await folderBelongsTo(user.id, kind, parsed.data.folderId))) {
      return { ok: false as const, message: "文件夹不存在" };
    }

    const bookmark = await createBookmark({
      userId: user.id,
      kind,
      externalId: null,
      folderId: parsed.data.folderId,
      url: normalized,
      title: parsed.data.title,
      summary: parsed.data.summary,
      note: parsed.data.note || null,
      tags: parsed.data.tags,
      siteName: parsed.data.siteName ?? (kind === "model" ? parsed.data.provider : null),
      faviconUrl: parsed.data.faviconUrl,
      coverUrl: parsed.data.coverUrl,
      meta: buildMeta(kind, parsed.data),
    });

    revalidateCollection();
    return { ok: true as const, id: bookmark.id };
  });
}

export async function updateBookmarkAction(
  kind: CollectionKind,
  id: string,
  input: unknown,
): Promise<ActionResult> {
  return guard(async () => {
    const user = await requireUser();
    if (!isCollectionKind(kind)) {
      return { ok: false as const, message: "收藏类型不正确" };
    }
    const parsed = saveSchema.safeParse(input);
    if (!parsed.success) return { ok: false as const, message: "填写内容不完整" };

    if (parsed.data.folderId && !(await folderBelongsTo(user.id, kind, parsed.data.folderId))) {
      return { ok: false as const, message: "文件夹不存在" };
    }

    const updated = await updateBookmark(user.id, id, {
      kind,
      folderId: parsed.data.folderId,
      title: parsed.data.title,
      summary: parsed.data.summary,
      note: parsed.data.note || null,
      tags: parsed.data.tags,
      siteName: parsed.data.siteName ?? (kind === "model" ? parsed.data.provider : null),
      faviconUrl: parsed.data.faviconUrl,
      coverUrl: parsed.data.coverUrl,
      ...(kind === "model" ? { meta: buildMeta(kind, parsed.data) } : {}),
    });
    if (!updated) return { ok: false as const, message: "条目不存在" };

    revalidateCollection();
    return { ok: true as const };
  });
}

export async function setArchivedAction(id: string, archived: boolean): Promise<ActionResult> {
  return guard(async () => {
    const user = await requireUser();
    await setArchived(user.id, id, archived);
    revalidateCollection();
    return { ok: true as const };
  });
}

export async function deleteBookmarksAction(ids: string[]): Promise<ActionResult> {
  return guard(async () => {
    const user = await requireUser();
    const parsed = z.array(z.string().uuid()).min(1).max(500).safeParse(ids);
    if (!parsed.success) return { ok: false as const, message: "请选择要删除的条目" };

    await deleteBookmarks(user.id, parsed.data);
    revalidateCollection();
    return { ok: true as const };
  });
}

export async function moveBookmarksAction(
  kind: CollectionKind,
  ids: string[],
  folderId: string | null,
): Promise<ActionResult<{ moved: number }>> {
  return guard(async () => {
    const user = await requireUser();
    if (!isCollectionKind(kind)) {
      return { ok: false as const, message: "收藏类型不正确" };
    }
    const parsed = z.array(z.string().uuid()).min(1).max(500).safeParse(ids);
    if (!parsed.success) return { ok: false as const, message: "请选择要移动的条目" };
    if (folderId && !(await folderBelongsTo(user.id, kind, folderId))) {
      return { ok: false as const, message: "文件夹不存在" };
    }

    const moved = await moveBookmarks(user.id, kind, parsed.data, folderId);
    revalidateCollection();
    return { ok: true as const, moved };
  });
}

export async function createFolderAction(
  kind: CollectionKind,
  rawName: string,
  parentId: string | null,
): Promise<ActionResult<{ id: string }>> {
  return guard(async () => {
    const user = await requireUser();
    if (!isCollectionKind(kind)) {
      return { ok: false as const, message: "收藏类型不正确" };
    }
    const parsed = z.string().trim().min(1).max(24).safeParse(rawName);
    if (!parsed.success) return { ok: false as const, message: "文件夹名称需为 1–24 个字符" };
    if (parentId && !z.string().uuid().safeParse(parentId).success) {
      return { ok: false as const, message: "父文件夹不存在" };
    }

    const id = await createFolder(user.id, kind, parsed.data, parentId);
    revalidateCollection();
    return { ok: true as const, id };
  });
}

export async function renameFolderAction(id: string, rawName: string): Promise<ActionResult> {
  return guard(async () => {
    const user = await requireUser();
    const parsed = z.string().trim().min(1).max(24).safeParse(rawName);
    if (!parsed.success) return { ok: false as const, message: "文件夹名称需为 1–24 个字符" };

    await renameFolder(user.id, id, parsed.data);
    revalidateCollection();
    return { ok: true as const };
  });
}

export async function deleteFolderAction(id: string): Promise<ActionResult> {
  return guard(async () => {
    const user = await requireUser();
    await deleteFolder(user.id, id);
    revalidateCollection();
    return { ok: true as const };
  });
}

const importEntrySchema = z.object({
  folderPath: z.array(z.string().trim().min(1).max(24)).max(8),
  title: z.string().trim().min(1).max(200),
  url: z.string().min(1),
  summary: z.string().trim().max(500).nullable().optional(),
  siteName: z.string().trim().max(80).nullable().optional(),
  faviconUrl: z.string().url().nullable().optional(),
  coverUrl: z.string().url().nullable().optional(),
});

export async function importBookmarksAction(
  rawEntries: unknown,
): Promise<ActionResult<{ created: number; skipped: number; foldersCreated: number }>> {
  return guard(async () => {
    const user = await requireUser();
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
      if (!normalized) continue;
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

    const result = await importBookmarks({ userId: user.id, kind: "site", entries });
    if (result.created > 0 || result.foldersCreated > 0) revalidateCollection();
    return { ok: true as const, ...result };
  });
}

export async function checkExistingUrlsAction(
  rawUrls: string[],
): Promise<ActionResult<{ existing: string[] }>> {
  return guard(async () => {
    const user = await requireUser();
    const parsed = z.array(z.string()).max(5000).safeParse(rawUrls);
    if (!parsed.success) return { ok: false as const, message: "链接列表不正确" };

    const urls = parsed.data
      .map((url) => normalizeUrl(url))
      .filter((url): url is string => Boolean(url));
    const existing = await findExistingUrls(user.id, "site", urls);
    return { ok: true as const, existing };
  });
}

const META_BATCH_SIZE = 25;
const META_CONCURRENCY = 4;
const META_DEADLINE_MS = 8000;

export type ImportMetaResult = {
  url: string;
  title: string;
  summary: string | null;
  siteName: string | null;
  faviconUrl: string | null;
  coverUrl: string | null;
  failed: boolean;
};

export async function fetchImportMetaAction(
  rawEntries: { url: string; title: string }[],
): Promise<ActionResult<{ results: ImportMetaResult[] }>> {
  return guard(async () => {
    const user = await requireUser();
    const parsed = z
      .array(z.object({ url: z.string().min(1), title: z.string().max(200).default("") }))
      .min(1)
      .max(META_BATCH_SIZE)
      .safeParse(rawEntries);
    if (!parsed.success) return { ok: false as const, message: "链接列表不正确" };

    const entries = parsed.data;
    if (!(await consumeFetchQuota(user.id, entries.length))) {
      return { ok: false as const, message: FETCH_QUOTA_MESSAGE };
    }
    const results: ImportMetaResult[] = new Array(entries.length);
    const deadline = Date.now() + META_DEADLINE_MS;
    let cursor = 0;

    async function worker() {
      while (cursor < entries.length) {
        const index = cursor++;
        const entry = entries[index];
        const fallback = entry.title.trim();
        try {
          const preview = await fetchSitePreview(entry.url, { deadline });
          results[index] = {
            url: entry.url,
            title: preview.title || fallback,
            summary: preview.summary,
            siteName: preview.siteName,
            faviconUrl: preview.faviconUrl,
            coverUrl: preview.coverUrl,
            failed: false,
          };
        } catch {
          results[index] = {
            url: entry.url,
            title: fallback,
            summary: null,
            siteName: null,
            faviconUrl: null,
            coverUrl: null,
            failed: true,
          };
        }
      }
    }

    await Promise.all(
      Array.from({ length: Math.min(META_CONCURRENCY, entries.length) }, () => worker()),
    );
    return { ok: true as const, results };
  });
}

export async function listLocalBookmarkSourcesAction(): Promise<
  ActionResult<{ sources: { id: string; browser: string; profile: string }[] }>
> {
  return guard(async () => {
    await requireUser();
    return { ok: true as const, sources: listLocalBookmarkSources() };
  });
}

export async function readLocalBookmarksAction(
  id: string,
): Promise<ActionResult<{ name: string; text: string }>> {
  return guard(async () => {
    await requireUser();
    const parsed = z.string().min(1).max(200).safeParse(id);
    if (!parsed.success) return { ok: false as const, message: "书签来源不正确" };

    try {
      const text = readLocalBookmarks(parsed.data);
      return { ok: true as const, name: `${parsed.data.replace("|", " · ")} · Bookmarks`, text };
    } catch (error) {
      return {
        ok: false as const,
        message:
          error instanceof Error
            ? error.message
            : "读取本机书签失败，请改用导出的 HTML 文件",
      };
    }
  });
}

export async function normalizeInputUrl(raw: string): Promise<string | null> {
  return toHttpUrl(raw);
}
