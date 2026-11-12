"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { collectionKinds, type CollectionKind } from "@/lib/kinds";
import { requireUser } from "@/server/auth/session";
import {
  cleanupTags,
  countBookmarks,
  deleteTag,
  listBookmarkIds,
  listBookmarks,
  renameTag,
  type Bookmark,
  type SortKey,
} from "@/server/db/bookmarks";

const PAGE_SIZE = 60;
const MAX_IDS = 5000;

const querySchema = z.object({
  kind: z.enum(collectionKinds),
  archived: z.boolean(),
  folderIds: z.array(z.string().uuid()).max(500).nullable(),
  unfiled: z.boolean(),
  tag: z.string().trim().min(1).max(20).nullable(),
  q: z.string().trim().max(120),
  sort: z.enum(["recent", "oldest", "title", "updated", "installs"]),
  partialOnly: z.boolean().optional(),
});

const pageSchema = querySchema.extend({
  page: z.number().int().min(1).max(5000),
  pageSize: z.number().int().min(1).max(120).default(PAGE_SIZE),
});

type Failure = { ok: false; message: string };

function guard<T>(run: () => Promise<T>): Promise<T | Failure> {
  return run().catch((error: unknown) => {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") {
      return { ok: false, message: "登录状态已失效，请重新登录" };
    }
    console.error("[collection query]", error);
    return { ok: false, message: "加载失败，请稍后重试" };
  });
}

export async function listBookmarksAction(
  raw: unknown,
): Promise<{ ok: true; items: Bookmark[]; total: number; page: number; pageSize: number } | Failure> {
  return guard(async () => {
    const user = await requireUser();
    const parsed = pageSchema.safeParse(raw);
    if (!parsed.success) return { ok: false as const, message: "筛选条件不正确" };

    const input = { userId: user.id, ...parsed.data };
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
  return guard(async () => {
    const user = await requireUser();
    const parsed = querySchema.safeParse(raw);
    if (!parsed.success) return { ok: false as const, message: "筛选条件不正确" };

    const ids = await listBookmarkIds({ userId: user.id, ...parsed.data }, MAX_IDS + 1);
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
  revalidatePath("/models");
}

export async function renameTagAction(
  kind: CollectionKind,
  from: string,
  to: string,
): Promise<{ ok: true; updated: number } | Failure> {
  return guard(async () => {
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
  return guard(async () => {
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

export async function cleanupTagsAction(
  kind: CollectionKind,
): Promise<{ ok: true; updated: number } | Failure> {
  return guard(async () => {
    const user = await requireUser();
    const parsedKind = kindSchema.safeParse(kind);
    if (!parsedKind.success) {
      return { ok: false as const, message: "收藏类型不正确" };
    }

    const updated = await cleanupTags(user.id, parsedKind.data);
    revalidateCollections();
    return { ok: true as const, updated };
  });
}

export type CollectionSort = SortKey;
