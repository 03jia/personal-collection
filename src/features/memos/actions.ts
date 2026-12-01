"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import {
  countMemos,
  createMemo,
  deleteMemo,
  getFirstMemoCreatedAt,
  listMemos,
  listMemoTags,
  listMemoDays,
  setMemoStatus,
  setMemoPinned,
  updateMemo,
  type Memo,
  type MemoTag,
  type MemoDayCount,
} from "@/server/db/memos";
import { normalizeUrl } from "@/lib/validation";
import { extractFirstUrl } from "./parse";
import {
  createMemoSchema,
  memoDateRangeSchema,
  memoCalendarSchema,
  listMemosSchema,
  updateMemoSchema,
  MEMO_PAGE_SIZE,
  type MemoTotals,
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

function revalidateMemoPaths(inboxChanged = false) {
  revalidatePath("/memos");
  if (inboxChanged) {
    revalidatePath("/sites");
    revalidatePath("/skills");
  }
}

function notFound(): Failure {
  return { ok: false, message: "这条随记不存在或已删除" };
}

export async function createMemoAction(
  input: unknown,
): Promise<ActionResult<{ memo: Memo }>> {
  return guard(
    async () => {
      const user = await requireUser();
      const parsed = createMemoSchema.safeParse(input);
      if (!parsed.success) return { ok: false as const, message: "请检查正文、标签与记录类型：正文 1–5000 字符，标签最多 8 个、每个 1–20 字符" };

      const rawSource =
        parsed.data.sourceUrl === undefined
          ? extractFirstUrl(parsed.data.body)
          : parsed.data.sourceUrl;
      const memo = await createMemo({
        userId: user.id,
        body: parsed.data.body,
        sourceUrl: normalizeMemoSource(rawSource),
        tags: parsed.data.tags,
        status: parsed.data.status,
      });
      revalidateMemoPaths(true);
      return { ok: true as const, memo };
    },
    { scope: "memos.create" },
  );
}

export async function updateMemoAction(
  id: string,
  input: unknown,
): Promise<ActionResult<{ memo: Memo }>> {
  return guard(
    async () => {
      const user = await requireUser();
      if (!idSchema.safeParse(id).success) return notFound();
      const parsed = updateMemoSchema.safeParse(input);
      if (!parsed.success) return { ok: false as const, message: "请检查正文与标签：正文 1–5000 字符，标签最多 8 个、每个 1–20 字符" };

      const memo = await updateMemo(user.id, id, {
        body: parsed.data.body,
        sourceUrl: normalizeMemoSource(parsed.data.sourceUrl),
        tags: parsed.data.tags,
      });
      if (!memo) return notFound();
      revalidateMemoPaths();
      return { ok: true as const, memo };
    },
    { scope: "memos.update" },
  );
}

export async function setMemoStatusAction(
  id: string,
  status: unknown,
): Promise<ActionResult> {
  return guard(
    async () => {
      const user = await requireUser();
      if (!idSchema.safeParse(id).success) return notFound();
      const parsed = z.enum(["inbox", "done"]).safeParse(status);
      if (!parsed.success) return { ok: false as const, message: "随记状态不正确" };
      const memo = await setMemoStatus(user.id, id, parsed.data);
      if (!memo) return notFound();
      revalidateMemoPaths(true);
      return { ok: true as const };
    },
    { scope: "memos.status" },
  );
}

export async function deleteMemoAction(id: string): Promise<ActionResult> {
  return guard(
    async () => {
      const user = await requireUser();
      if (!idSchema.safeParse(id).success) return notFound();
      if (!(await deleteMemo(user.id, id))) return notFound();
      revalidateMemoPaths(true);
      return { ok: true as const };
    },
    { scope: "memos.delete" },
  );
}

export async function setMemoPinnedAction(id: string, pinned: unknown): Promise<ActionResult<{ memo: Memo }>> {
  return guard(async () => {
    const user = await requireUser();
    if (!idSchema.safeParse(id).success) return notFound();
    const parsed = z.boolean().safeParse(pinned);
    if (!parsed.success) return { ok: false as const, message: "置顶状态不正确" };
    const memo = await setMemoPinned(user.id, id, parsed.data);
    if (!memo) return { ok: false as const, message: "笔记不存在或已删除，请刷新后重试" };
    revalidateMemoPaths();
    return { ok: true as const, memo };
  }, { scope: "memos.pin" });
}

export async function listMemosAction(
  input: unknown,
): Promise<ActionResult<{ items: Memo[]; total: number }>> {
  return guard(
    async () => {
      const user = await requireUser();
      const parsed = listMemosSchema.safeParse(input);
      if (!parsed.success) {
        const overLimit = parsed.error.issues.find((issue) => issue.code === "too_big");
        const message = overLimit?.path[0] === "q"
          ? "搜索内容最多 120 字符，请缩短后重试"
          : overLimit?.path[0] === "offset"
            ? "已达到列表浏览上限，请按日期、标签或关键词缩小范围后重试"
            : "筛选条件不正确";
        return { ok: false as const, message };
      }

      const query = { ...parsed.data, userId: user.id };
      const [items, total] = await Promise.all([
        listMemos({ ...query, limit: MEMO_PAGE_SIZE }),
        countMemos(query),
      ]);
      return { ok: true as const, items, total };
    },
    { scope: "memos.list" },
  );
}

export async function getMemoSummaryAction(
  input: unknown,
): Promise<ActionResult<{ totals: MemoTotals; tags: MemoTag[] }>> {
  return guard(
    async () => {
      const user = await requireUser();
      const parsed = memoDateRangeSchema.safeParse(input);
      if (!parsed.success) return { ok: false as const, message: "日期范围不正确" };
      const [note, inbox, done, today, tags] = await Promise.all([
        countMemos({ userId: user.id, status: "note" }),
        countMemos({ userId: user.id, status: "inbox" }),
        countMemos({ userId: user.id, status: "done" }),
        countMemos({ userId: user.id, ...parsed.data }),
        listMemoTags(user.id),
      ]);
      return { ok: true as const, totals: { note, inbox, done, today }, tags };
    },
    { scope: "memos.summary" },
  );
}

export async function listMemoDaysAction(
  input: unknown,
): Promise<ActionResult<{ days: MemoDayCount[]; firstCreatedAt: string | null }>> {
  return guard(async () => {
    const user = await requireUser();
    const parsed = memoCalendarSchema.safeParse(input);
    if (!parsed.success) return { ok: false as const, message: "日期范围或时区不正确，请重新打开日期选择器" };
    const [days, firstCreatedAt] = await Promise.all([
      listMemoDays({ ...parsed.data, userId: user.id }),
      getFirstMemoCreatedAt(user.id),
    ]);
    return { ok: true as const, days, firstCreatedAt };
  }, { scope: "memos.calendar" });
}
