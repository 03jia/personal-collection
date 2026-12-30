"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { collectionKindMeta, collectionKinds, type CollectionKind } from "@/lib/kinds";
import { requireWritableUser } from "@/server/auth/session";
import { guard, type Failure } from "./action-guard";
import type { SortKey } from "@/server/db/bookmarks";
import { deleteTag, renameTag } from "@/server/db/tags";

const run = <T,>(fn: () => Promise<T>) =>
  guard(fn, { scope: "collection", fallbackMessage: "加载失败，请稍后重试" });

const kindSchema = z.enum(collectionKinds);
const tagSchema = z.string().trim().min(1).max(20);

function revalidateCollection(kind: CollectionKind) {
  revalidatePath(collectionKindMeta[kind].route);
}

export async function renameTagAction(
  expectedUserId: string,
  kind: CollectionKind,
  from: string,
  to: string,
): Promise<{ ok: true; updated: number } | Failure> {
  return run(async () => {
    const user = await requireWritableUser(expectedUserId);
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
    revalidateCollection(parsedKind.data);
    return { ok: true as const, updated };
  });
}

export async function deleteTagAction(
  expectedUserId: string,
  kind: CollectionKind,
  name: string,
): Promise<{ ok: true; updated: number } | Failure> {
  return run(async () => {
    const user = await requireWritableUser(expectedUserId);
    const parsedKind = kindSchema.safeParse(kind);
    const parsedName = tagSchema.safeParse(name);
    if (!parsedKind.success || !parsedName.success) {
      return { ok: false as const, message: "标签名称不正确" };
    }

    const updated = await deleteTag(user.id, parsedKind.data, parsedName.data);
    revalidateCollection(parsedKind.data);
    return { ok: true as const, updated };
  });
}

export type CollectionSort = SortKey;
