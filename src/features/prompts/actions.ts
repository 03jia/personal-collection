"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { guard, type Failure } from "@/features/collection/action-guard";
import { editConflict, originalOrganization } from "@/features/collection/bookmark-edit";
import { collectionKindMeta } from "@/lib/kinds";
import { requireWritableUser } from "@/server/auth/session";
import {
  type Bookmark,
  createBookmark,
  listBookmarkProjection,
  updateBookmark,
} from "@/server/db/bookmarks";
import { folderBelongsTo } from "@/server/db/folders";

const idSchema = z.string().uuid();
const promptSchema = z.object({
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1).max(20_000),
  folderId: idSchema.nullable().default(null),
  tags: z.array(z.string().trim().min(1).max(20)).max(8).default([]),
  original: originalOrganization.extend({ title: z.string().max(120) }).optional(),
});

async function promptFields(userId: string, input: unknown) {
  const parsed = promptSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, message: "填写内容不完整" };

  const { title, body, folderId, tags } = parsed.data;
  if (folderId && !(await folderBelongsTo(userId, "prompt", folderId))) {
    return { ok: false as const, message: "文件夹不存在" };
  }
  return { ok: true as const, data: { title, note: body, folderId, tags: [...new Set(tags)] }, original: parsed.data.original };
}

const run = <T,>(fn: () => Promise<T>) => guard(fn, { scope: "prompts" });

export async function createPromptAction(
  expectedUserId: string,
  input: unknown,
): Promise<{ ok: true; id: string; bookmark: Bookmark } | Failure> {
  return run(async () => {
    const user = await requireWritableUser(expectedUserId);
    const fields = await promptFields(user.id, input);
    if (!fields.ok) return fields;

    const bookmark = await createBookmark({
      userId: user.id,
      kind: "prompt",
      externalId: null,
      url: `prompt://${crypto.randomUUID()}`,
      ...fields.data,
      summary: null,
      siteName: null,
      faviconUrl: null,
      coverUrl: null,
      meta: {},
    });
    revalidatePath(collectionKindMeta.prompt.route);
    return { ok: true as const, id: bookmark.id, bookmark: listBookmarkProjection(bookmark) };
  });
}

export async function updatePromptAction(
  expectedUserId: string,
  id: string,
  input: unknown,
): Promise<{ ok: true; bookmark: Bookmark } | Failure> {
  return run(async () => {
    const user = await requireWritableUser(expectedUserId);
    if (!idSchema.safeParse(id).success) return { ok: false as const, message: "条目不存在" };
    const fields = await promptFields(user.id, input);
    if (!fields.ok) return fields;

    const updated = await updateBookmark(user.id, "prompt", id, { ...fields.data, original: fields.original });
    if (!updated) return fields.original ? editConflict : { ok: false as const, message: "条目不存在" };
    revalidatePath(collectionKindMeta.prompt.route);
    return { ok: true as const, bookmark: listBookmarkProjection(updated) };
  });
}
