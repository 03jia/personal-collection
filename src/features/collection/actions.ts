"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { COLLECTION_PAGE_SIZE, collectionKinds, type CollectionKind } from "@/lib/kinds";
import { requireUser } from "@/server/auth/session";
import { guard, type Failure } from "./action-guard";
import {
  countBookmarks,
  listBookmarkIds,
  listBookmarks,
  type Bookmark,
  type SortKey,
} from "@/server/db/bookmarks";
import { deleteTag, renameTag } from "@/server/db/tags";

const MAX_IDS = 5000;

const querySchema = z.object({
  expectedUserId: z.string().uuid(),
  kind: z.enum(collectionKinds),
  folderIds: z.array(z.string().uuid()).max(500).nullable(),
  unfiled: z.boolean(),
  tag: z.string().trim().min(1).max(20).nullable(),
  q: z.string().trim().max(120),
  sort: z.enum(["recent", "oldest", "title", "updated", "installs"]),
  partialOnly: z.boolean().optional(),
});

const pageSchema = querySchema.extend({
  page: z.number().int().min(1).max(5000),
  pageSize: z.number().int().min(1).max(120).default(COLLECTION_PAGE_SIZE),
});

const run = <T,>(fn: () => Promise<T>) =>
  guard(fn, { scope: "collection", fallbackMessage: "加载失败，请稍后重试" });

export async function listBookmarksAction(
  raw: unknown,
): Promise<{ ok: true; items: Bookmark[]; total: number; page: number; pageSize: number } | Failure> {
  return run(async () => {
    const user = await requireUser();
    const parsed = pageSchema.safeParse(raw);
    if (!parsed.success) return { ok: false as const, message: "筛选条件不正确" };

    const { expectedUserId, ...query } = parsed.data;
    if (expectedUserId !== user.id) {
      return { ok: false as const, code: "UNAUTHENTICATED" as const, message: "账号已切换，请刷新页面后重试" };
    }
    const input = { ...query, userId: user.id };
    const [items, total] = await Promise.all([
      listBookmarks({
        ...input,
        limit: parsed.data.pageSize,
        offset: (parsed.data.page - 1) * parsed.data.pageSize,
      }),
      countBookmarks(input),
    ]);

    return {
      ok: true as const,
      items,
      total,
      page: parsed.data.page,
      pageSize: parsed.data.pageSize,
    };
  });
}

export async function listBookmarkIdsAction(
  raw: unknown,
): Promise<{ ok: true; ids: string[]; truncated: boolean } | Failure> {
  return run(async () => {
    const user = await requireUser();
    const parsed = querySchema.safeParse(raw);
    if (!parsed.success) return { ok: false as const, message: "筛选条件不正确" };

    const { expectedUserId, ...query } = parsed.data;
    if (expectedUserId !== user.id) {
      return { ok: false as const, code: "UNAUTHENTICATED" as const, message: "账号已切换，请刷新页面后重试" };
    }
    const ids = await listBookmarkIds({ ...query, userId: user.id }, MAX_IDS + 1);
    return {
      ok: true as const,
      ids: ids.slice(0, MAX_IDS),
      truncated: ids.length > MAX_IDS,
    };
  });
}

const kindSchema = z.enum(collectionKinds);
const tagSchema = z.string().trim().min(1).max(20);

function revalidateCollections() {
  revalidatePath("/sites");
  revalidatePath("/skills");
}

export async function renameTagAction(
  kind: CollectionKind,
  from: string,
  to: string,
): Promise<{ ok: true; updated: number } | Failure> {
  return run(async () => {
    const user = await requireUser();
    const parsedKind = kindSchema.safeParse(kind);
    const parsedFrom = tagSchema.safeParse(from);
    const parsedTo = tagSchema.safeParse(to);
    if (!parsedKind.success || !parsedFrom.success || !parsedTo.success) {
      return { ok: false as const, message: "标签名称需为 1–20 个字符" };
    }
    if (parsedFrom.data === parsedTo.data) return { ok: true as const, updated: 0 };

    const updated = await renameTag(
      user.id,
      parsedKind.data,
      parsedFrom.data,
      parsedTo.data,
    );
    revalidateCollections();
    return { ok: true as const, updated };
  });
}

export async function deleteTagAction(
  kind: CollectionKind,
  name: string,
): Promise<{ ok: true; updated: number } | Failure> {
  return run(async () => {
    const user = await requireUser();
    const parsedKind = kindSchema.safeParse(kind);
    const parsedName = tagSchema.safeParse(name);
    if (!parsedKind.success || !parsedName.success) {
      return { ok: false as const, message: "标签名称不正确" };
    }

    const updated = await deleteTag(user.id, parsedKind.data, parsedName.data);
    revalidateCollections();
    return { ok: true as const, updated };
  });
}

export type CollectionSort = SortKey;
