import { z } from "zod";

export const MEMO_PAGE_SIZE = 20;
export const MEMO_BODY_MAX = 5000;
export const MEMO_SOURCE_MAX = 2000;

export const memoStatuses = ["inbox", "done"] as const;
export type MemoStatus = (typeof memoStatuses)[number];

const bodySchema = z
  .string()
  .max(MEMO_BODY_MAX)
  .refine((value) => value.trim().length > 0, "正文不能为空");

const sourceUrlSchema = z.string().max(MEMO_SOURCE_MAX).nullable().optional();
const tagsSchema = z.array(z.string().trim().min(1).max(20)).max(8).default([]);

export const createMemoSchema = z.object({
  body: bodySchema,
  sourceUrl: sourceUrlSchema,
  tags: tagsSchema,
});

export const updateMemoSchema = z.object({
  body: bodySchema,
  sourceUrl: sourceUrlSchema,
  tags: tagsSchema,
});

export const memoStatusSchema = z.enum(memoStatuses);

export const listMemosSchema = z.object({
  status: memoStatusSchema,
  q: z.string().trim().optional(),
  tag: z.string().trim().min(1).max(20).optional(),
  offset: z.number().int().min(0),
});
