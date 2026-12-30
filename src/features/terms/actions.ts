"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { guard } from "@/features/collection/action-guard";
import { collectionKindMeta } from "@/lib/kinds";
import { normalizeTermKey, termMetaSchema } from "@/lib/term-meta";
import { requireWritableUser } from "@/server/auth/session";
import {
  createBookmark, findBookmarkByExternalId, listBookmarkProjection, updateBookmark,
} from "@/server/db/bookmarks";
import { folderBelongsTo } from "@/server/db/folders";
import { importTerms } from "@/server/db/terms-import";

const idSchema = z.string().uuid();
const termSchema = z.object({
  title: z.string().trim().min(1).max(80),
  summary: z.string().trim().min(1).max(300),
  note: z.string().trim().min(1).max(4000),
  tags: z.array(z.string().trim().min(1).max(20)).max(8).default([])
    .transform(tags => [...new Set(tags)]),
  meta: termMetaSchema.default({}),
});
const editSchema = termSchema.extend({ folderId: idSchema.nullable().default(null) });
const importSchema = z.object({
  entries: z.array(termSchema.extend({
    folderPath: z.array(z.string().trim().min(1).max(24)).max(8).default([]),
  })).min(1).max(100),
  conflictMode: z.enum(["skip", "overwrite"]),
});

const duplicate = { ok: false, message: "术语库中已存在同名术语" } as const;

function mapError(error: unknown): string | null {
  const cause = error && typeof error === "object" && "cause" in error ? error.cause : null;
  for (const value of [error, cause]) {
    if (value instanceof Error && value.message.includes("bookmarks_user_kind_external_unique")) return duplicate.message;
    if (value && typeof value === "object" && "constraint" in value &&
      value.constraint === "bookmarks_user_kind_external_unique") return duplicate.message;
  }
  return null;
}

const run = <T,>(fn: () => Promise<T>) => guard(fn, { scope: "terms", mapError });

async function termFields(userId: string, input: unknown, id?: string) {
  const parsed = editSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, message: "术语内容不完整或超出长度限制" };
  const { title, meta, folderId } = parsed.data;
  if (folderId && !(await folderBelongsTo(userId, "term", folderId))) {
    return { ok: false as const, message: "文件夹不存在" };
  }
  const externalId = normalizeTermKey(title, meta.en);
  const existing = await findBookmarkByExternalId(userId, "term", externalId);
  if (existing && existing.id !== id) return duplicate;
  return { ok: true as const, data: { ...parsed.data, externalId } };
}

export async function createTermAction(expectedUserId: string, input: unknown) {
  return run(async () => {
    const user = await requireWritableUser(expectedUserId);
    const fields = await termFields(user.id, input);
    if (!fields.ok) return fields;
    const bookmark = await createBookmark({
      ...fields.data, userId: user.id, kind: "term", url: `term://${crypto.randomUUID()}`,
      siteName: null, faviconUrl: null, coverUrl: null,
    });
    revalidatePath(collectionKindMeta.term.route);
    return { ok: true as const, id: bookmark.id, bookmark: listBookmarkProjection(bookmark) };
  });
}

export async function updateTermAction(expectedUserId: string, id: string, input: unknown) {
  return run(async () => {
    const user = await requireWritableUser(expectedUserId);
    if (!idSchema.safeParse(id).success) return { ok: false as const, message: "术语不存在" };
    const fields = await termFields(user.id, input, id);
    if (!fields.ok) return fields;
    const bookmark = await updateBookmark(user.id, "term", id, fields.data);
    if (!bookmark) return { ok: false as const, message: "术语不存在" };
    revalidatePath(collectionKindMeta.term.route);
    return { ok: true as const, bookmark: listBookmarkProjection(bookmark) };
  });
}

export async function importTermsAction(expectedUserId: string, input: unknown) {
  return run(async () => {
    const user = await requireWritableUser(expectedUserId);
    const parsed = importSchema.safeParse(input);
    if (!parsed.success) return { ok: false as const, message: "请检查术语内容和领域路径，每次可导入 1–100 条" };
    const result = await importTerms({
      userId: user.id,
      conflictMode: parsed.data.conflictMode,
      entries: parsed.data.entries.map(entry => ({
        ...entry, externalId: normalizeTermKey(entry.title, entry.meta.en),
      })),
    });
    revalidatePath(collectionKindMeta.term.route);
    return { ok: true as const, ...result };
  });
}
