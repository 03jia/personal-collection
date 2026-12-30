"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireWritableUser } from "@/server/auth/session";
import {
  createMemo,
  syncMemo,
  deleteMemo,
  renameMemoTag,
  setMemoStatus,
  setMemoPinned,
  updateMemo,
  type Memo,
} from "@/server/db/memos";
import { normalizeUrl } from "@/lib/validation";
import { extractFirstUrl } from "./parse";
import {
  createMemoSchema,
  syncMemoSchema,
  renameMemoTagSchema,
  updateMemoSchema,
} from "./schema";
import { guard, type Failure } from "@/features/collection/action-guard";

export type ActionResult<T = undefined> =
  | ({ ok: true } & (T extends undefined ? object : T))
  | Failure;

const idSchema = z.string().uuid();

function normalizeMemoSource(value: string | null | undefined): string | null {
  if (!value?.trim()) return null;
  const normalized = normalizeUrl(value);
  return normalized && normalized.length <= 2000 ? normalized : null;
}

function revalidateMemoPaths() {
  revalidatePath("/memos");
}

function notFound(): Failure {
  return { ok: false, message: "这条随记不存在或已删除" };
}

export async function renameMemoTagAction(expectedUserId: string, input: unknown): Promise<ActionResult<{ updated: number }>> {
  return guard(async () => {
    const user = await requireWritableUser(expectedUserId);
    const parsed = renameMemoTagSchema.safeParse(input);
    if (!parsed.success) return { ok: false as const, message: "请检查标签类型与名称：名称为 1–20 个字符" };
    const { type, from, to } = parsed.data;
    if (from === to) return { ok: true as const, updated: 0 };
    const updated = await renameMemoTag(user.id, type, from, to);
    revalidateMemoPaths();
    return { ok: true as const, updated };
  }, { scope: "memos.tags.rename", fallbackMessage: "标签暂时无法重命名，请保留输入后重试" });
}

export async function syncMemoAction(input: unknown): Promise<ActionResult<{ memo: Memo }>> {
  return guard(async () => {
    const parsed = syncMemoSchema.safeParse(input);
    if (!parsed.success) return { ok: false as const, message: "本机记录格式不正确，请导出备份后检查正文、标签与记录时间" };
    const user = await requireWritableUser(parsed.data.expectedUserId);
    const { clientId, createdAt, title, body, tags, status, sourceUrl } = parsed.data;
    const memo = await syncMemo({ id: clientId, userId: user.id, title, body, tags, status,
      createdAt: new Date(createdAt), sourceUrl: normalizeMemoSource(sourceUrl === undefined ? extractFirstUrl(body) : sourceUrl) });
    if (!memo) return { ok: false as const, message: "记录编号冲突，请先导出本机备份后联系维护者" };
    revalidateMemoPaths();
    return { ok: true as const, memo };
  }, { scope: "memos.sync", fallbackMessage: "云端暂时无法同步，本机记录已保留，请稍后重试" });
}

export async function createMemoAction(
  expectedUserId: string,
  input: unknown,
): Promise<ActionResult<{ memo: Memo }>> {
  return guard(
    async () => {
      const user = await requireWritableUser(expectedUserId);
      const parsed = createMemoSchema.safeParse(input);
      if (!parsed.success) return { ok: false as const, message: "请检查正文、标签与记录类型：正文 1–5000 字符，标签最多 8 个、每个 1–20 字符" };

      const rawSource =
        parsed.data.sourceUrl === undefined
          ? extractFirstUrl(parsed.data.body)
          : parsed.data.sourceUrl;
      const memo = await createMemo({
        userId: user.id,
        title: parsed.data.title,
        body: parsed.data.body,
        sourceUrl: normalizeMemoSource(rawSource),
        tags: parsed.data.tags,
        status: parsed.data.status,
      });
      revalidateMemoPaths();
      return { ok: true as const, memo };
    },
    { scope: "memos.create" },
  );
}

export async function updateMemoAction(
  expectedUserId: string,
  id: string,
  input: unknown,
): Promise<ActionResult<{ memo: Memo }> | (Failure & { conflict: true })> {
  return guard(
    async () => {
      const user = await requireWritableUser(expectedUserId);
      if (!idSchema.safeParse(id).success) return notFound();
      const parsed = updateMemoSchema.safeParse(input);
      if (!parsed.success) return { ok: false as const, message: "请检查正文与标签：正文 1–5000 字符，标签最多 8 个、每个 1–20 字符" };

      const memo = await updateMemo(user.id, id, {
        title: parsed.data.title,
        body: parsed.data.body,
        sourceUrl: normalizeMemoSource(parsed.data.sourceUrl),
        tags: parsed.data.tags,
        original: parsed.data.original,
      });
      if (!memo) return parsed.data.original
        ? { ok: false as const, conflict: true as const, message: "这条随记已在其他地方修改或删除。请先复制当前输入，再重新打开核对。" }
        : notFound();
      revalidateMemoPaths();
      return { ok: true as const, memo };
    },
    { scope: "memos.update" },
  );
}

export async function setMemoStatusAction(
  expectedUserId: string,
  id: string,
  status: unknown,
): Promise<ActionResult<{ memo: Memo }>> {
  return guard(
    async () => {
      const user = await requireWritableUser(expectedUserId);
      if (!idSchema.safeParse(id).success) return notFound();
      const parsed = z.enum(["inbox", "done"]).safeParse(status);
      if (!parsed.success) return { ok: false as const, message: "随记状态不正确" };
      const memo = await setMemoStatus(user.id, id, parsed.data);
      if (!memo) return notFound();
      revalidateMemoPaths();
      return { ok: true as const, memo };
    },
    { scope: "memos.status" },
  );
}

export async function deleteMemoAction(expectedUserId: string, id: string): Promise<ActionResult> {
  return guard(
    async () => {
      const user = await requireWritableUser(expectedUserId);
      if (!idSchema.safeParse(id).success) return notFound();
      if (!(await deleteMemo(user.id, id))) return notFound();
      revalidateMemoPaths();
      return { ok: true as const };
    },
    { scope: "memos.delete" },
  );
}

export async function setMemoPinnedAction(expectedUserId: string, id: string, pinned: unknown): Promise<ActionResult<{ memo: Memo }>> {
  return guard(async () => {
    const user = await requireWritableUser(expectedUserId);
    if (!idSchema.safeParse(id).success) return notFound();
    const parsed = z.boolean().safeParse(pinned);
    if (!parsed.success) return { ok: false as const, message: "置顶状态不正确" };
    const memo = await setMemoPinned(user.id, id, parsed.data);
    if (!memo) return { ok: false as const, message: "笔记不存在或已删除，请刷新后重试" };
    revalidateMemoPaths();
    return { ok: true as const, memo };
  }, { scope: "memos.pin" });
}
