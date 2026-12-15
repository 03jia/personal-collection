import { z } from "zod";

export const MEMO_MEMORY_LIMIT = 2000;
export const MEMO_PAGE_SIZE = 20;
export const MEMO_TITLE_MAX = 120;
export const MEMO_BODY_MAX = 5000;
export const MEMO_SOURCE_MAX = 2000;
export const MEMO_SEARCH_MAX = 120;
export const MEMO_OFFSET_MAX = 100000;

export const memoStatuses = ["note", "inbox", "done"] as const;
export type MemoStatus = (typeof memoStatuses)[number];
export type MemoViewFilter = MemoStatus | "all" | "today";
export type MemoDateRange = { createdFrom: string; createdBefore: string };
export type MemoTotals = { note: number; inbox: number; done: number; today?: number };
export const memoStatusSchema = z.enum(memoStatuses);

const titleSchema = z
  .string()
  .max(MEMO_TITLE_MAX)
  .nullable()
  .optional()
  .transform((value) => value?.trim() || null);

const bodySchema = z
  .string()
  .max(MEMO_BODY_MAX)
  .refine((value) => value.trim().length > 0, "正文不能为空");

const sourceUrlSchema = z.string().max(MEMO_SOURCE_MAX).nullable().optional();
const tagsSchema = z.array(z.string().trim().min(1).max(20)).max(8).default([]);
const memoTagTypeSchema = z.enum(["note", "todo"]);
export const renameMemoTagSchema = z.object({
  type: memoTagTypeSchema,
  from: z.string().trim().min(1).max(20),
  to: z.string().trim().min(1).max(20),
});

export const createMemoSchema = z.object({
  title: titleSchema,
  body: bodySchema,
  sourceUrl: sourceUrlSchema,
  tags: tagsSchema,
  status: z.enum(["note", "inbox"]).default("note"),
});

export const syncMemoSchema = createMemoSchema.extend({
  clientId: z.string().uuid(),
  expectedUserId: z.string().uuid(),
  createdAt: z.string().datetime({ offset: true }),
});

export const updateMemoSchema = z.object({
  title: titleSchema,
  body: bodySchema,
  sourceUrl: sourceUrlSchema,
  tags: tagsSchema,
});

const dateTimeSchema = z.string().datetime({ offset: true });
function validDateRange(input: Partial<MemoDateRange>) {
  if (!input.createdFrom && !input.createdBefore) return true;
  return Boolean(input.createdFrom && input.createdBefore &&
    Date.parse(input.createdFrom) < Date.parse(input.createdBefore));
}

export const memoDateRangeSchema = z.object({
  createdFrom: dateTimeSchema,
  createdBefore: dateTimeSchema,
}).refine(validDateRange);

export const memoCalendarSchema = z.object({
  createdFrom: dateTimeSchema,
  createdBefore: dateTimeSchema,
  timeZone: z.string().min(1).max(100).refine((timeZone) => {
    try { new Intl.DateTimeFormat("en", { timeZone }); return true; } catch { return false; }
  }),
}).refine(validDateRange).refine((input) =>
  Date.parse(input.createdBefore) - Date.parse(input.createdFrom) <= 32 * 86400000,
);

export const listMemosSchema = z.object({
  status: memoStatusSchema.optional(),
  createdFrom: dateTimeSchema.optional(),
  createdBefore: dateTimeSchema.optional(),
  q: z.string().trim().max(MEMO_SEARCH_MAX).optional(),
  tag: z.string().trim().min(1).max(20).optional(),
  tagType: memoTagTypeSchema.optional(),
  offset: z.number().int().min(0).max(MEMO_OFFSET_MAX),
}).refine(validDateRange);
