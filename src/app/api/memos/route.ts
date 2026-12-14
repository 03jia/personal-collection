import { z } from "zod";
import { guard } from "@/features/collection/action-guard";
import { listMemosSchema, memoCalendarSchema, memoDateRangeSchema, MEMO_PAGE_SIZE } from "@/features/memos/schema";
import { readInput, readResponse } from "@/lib/read-api";
import { requireUser } from "@/server/auth/session";
import { countMemos, countMemoTotals, getFirstMemoCreatedAt, listMemoDataset, listMemoDays, listMemos, listMemoTags } from "@/server/db/memos";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const requestSchema = z.object({
  mode: z.enum(["dataset", "list", "summary", "days"]),
  expectedUserId: z.string().uuid(),
  input: z.unknown().optional(),
});

export async function GET(request: Request) {
  const result = await guard(async () => {
    const user = await requireUser();
    const parsed = requestSchema.safeParse(readInput(request));
    if (!parsed.success) return { ok: false as const, message: "筛选条件不正确" };
    const { mode, expectedUserId, input } = parsed.data;
    if (expectedUserId !== user.id) {
      return { ok: false as const, code: "UNAUTHENTICATED" as const, message: "账号已切换，请刷新页面后重试" };
    }

    if (mode === "dataset") {
      const items = await listMemoDataset(user.id);
      return { ok: true as const, items, fetchedAt: Date.now() };
    }

    if (mode === "summary") {
      const range = memoDateRangeSchema.safeParse(input);
      if (!range.success) return { ok: false as const, message: "日期范围不正确" };
      const [totals, tags] = await Promise.all([
        countMemoTotals(user.id, range.data),
        listMemoTags(user.id),
      ]);
      return { ok: true as const, totals, tags };
    }

    if (mode === "days") {
      const range = memoCalendarSchema.safeParse(input);
      if (!range.success) return { ok: false as const, message: "日期范围或时区不正确，请重新打开日期选择器" };
      const [days, firstCreatedAt] = await Promise.all([
        listMemoDays({ ...range.data, userId: user.id }),
        getFirstMemoCreatedAt(user.id),
      ]);
      return { ok: true as const, days, firstCreatedAt };
    }

    const filters = listMemosSchema.safeParse(input);
    if (!filters.success) {
      const overLimit = filters.error.issues.find((issue) => issue.code === "too_big");
      const message = overLimit?.path[0] === "q"
        ? "搜索内容最多 120 字符，请缩短后重试"
        : overLimit?.path[0] === "offset"
          ? "已达到列表浏览上限，请按日期、标签或关键词缩小范围后重试"
          : "筛选条件不正确";
      return { ok: false as const, message };
    }

    const query = { ...filters.data, userId: user.id };
    const [items, total] = await Promise.all([
      listMemos({ ...query, limit: MEMO_PAGE_SIZE }),
      countMemos(query),
    ]);
    return { ok: true as const, items, total };
  }, { scope: "memos.read" });

  return readResponse(result);
}
