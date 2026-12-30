import { z } from "zod";

// 原值只用于校验并发修改，不能像新输入一样 trim 或补默认值。
export const originalOrganization = z.object({
  folderId: z.string().uuid().nullable(),
  tags: z.array(z.string().max(20)).max(8),
  note: z.string().max(20_000).nullable(),
});

export const editConflict = {
  ok: false,
  message: "这条收藏已在其他地方修改或删除。请先复制当前输入，再刷新页面核对。",
} as const;
