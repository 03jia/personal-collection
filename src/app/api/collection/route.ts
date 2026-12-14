import { z } from "zod";
import { guard } from "@/features/collection/action-guard";
import { COLLECTION_MEMORY_LIMIT, COLLECTION_PAGE_SIZE, collectionKinds } from "@/lib/kinds";
import { readInput, readResponse } from "@/lib/read-api";
import { requireUser } from "@/server/auth/session";
import { countBookmarks, countPartialBookmarks, listExternalIds, listBookmarkIds, listBookmarks, listCollectionDataset, type ListInput } from "@/server/db/bookmarks";
import { getCollectionOverview } from "@/server/db/folders";
import { listTags } from "@/server/db/tags";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_IDS = 5000;
const MAX_FOLDER_IDS = 500;
const folderIdsSchema = z.array(z.string().uuid()).max(MAX_FOLDER_IDS);
const packedFolderIdsSchema = z.string()
  .max(Math.ceil(MAX_FOLDER_IDS * 16 * 4 / 3))
  .regex(/^[A-Za-z0-9_-]+$/)
  .transform((value, ctx) => {
    const packed = Buffer.from(value, "base64url");
    if (!packed.length || packed.length % 16 !== 0 || packed.toString("base64url") !== value) {
      ctx.addIssue({ code: "custom", message: "Invalid packed folder IDs" });
      return z.NEVER;
    }
    return packed.toString("hex").match(/.{32}/g)!.map((uuid) => (
      `${uuid.slice(0, 8)}-${uuid.slice(8, 12)}-${uuid.slice(12, 16)}-${uuid.slice(16, 20)}-${uuid.slice(20)}`
    ));
  })
  .pipe(folderIdsSchema);

const identitySchema = z.object({
  expectedUserId: z.string().uuid(),
  kind: z.enum(collectionKinds),
});

const querySchema = identitySchema.extend({
  folderIds: z.union([folderIdsSchema, packedFolderIdsSchema]).nullable(),
  unfiled: z.boolean(),
  tag: z.string().trim().min(1).max(20).nullable(),
  q: z.string().trim().max(120),
  sort: z.enum(["recent", "oldest", "title", "updated", "installs"]),
  partialOnly: z.boolean().optional(),
});

const requestSchema = z.discriminatedUnion("mode", [
  querySchema.extend({
    mode: z.literal("page"),
    page: z.number().int().min(1).max(5000),
    pageSize: z.number().int().min(1).max(120).default(COLLECTION_PAGE_SIZE),
  }),
  querySchema.extend({ mode: z.literal("ids") }),
  identitySchema.extend({ mode: z.literal("dataset") }),
]);

function listInput(userId: string, query: z.output<typeof querySchema>): ListInput {
  const { kind, folderIds, unfiled, tag, q, sort, partialOnly } = query;
  return { userId, kind, folderIds, unfiled, tag, q, sort, partialOnly };
}

export async function GET(request: Request) {
  const result = await guard(async () => {
    const user = await requireUser();
    const parsed = requestSchema.safeParse(readInput(request));
    if (!parsed.success) return { ok: false as const, message: "筛选条件不正确" };

    const { expectedUserId, kind } = parsed.data;
    if (expectedUserId !== user.id) {
      return { ok: false as const, code: "UNAUTHENTICATED" as const, message: "账号已切换，请刷新页面后重试" };
    }

    if (parsed.data.mode === "dataset") {
      const [overview, tags] = await Promise.all([
        getCollectionOverview(user.id, kind),
        listTags(user.id, kind),
      ]);
      const items = overview.stats.total <= COLLECTION_MEMORY_LIMIT
        ? await listCollectionDataset(user.id, kind)
        : null;
      // 后台同步也可能首次跨过上限，此时旧的全量首屏没有分页模式所需的 Skills 统计。
      if (!items && kind === "skill") {
        const [savedExternalIds, partialCount] = await Promise.all([
          listExternalIds(user.id, kind), countPartialBookmarks(user.id, kind),
        ]);
        return { ok: true as const, items, ...overview, tags, savedExternalIds, partialCount, fetchedAt: Date.now() };
      }
      return { ok: true as const, items, ...overview, tags, fetchedAt: Date.now() };
    }

    const input = listInput(user.id, parsed.data);
    if (parsed.data.mode === "ids") {
      const ids = await listBookmarkIds(input, MAX_IDS + 1);
      return { ok: true as const, ids: ids.slice(0, MAX_IDS), truncated: ids.length > MAX_IDS };
    }

    const { page, pageSize } = parsed.data;
    const [items, total] = await Promise.all([
      listBookmarks({ ...input, limit: pageSize, offset: (page - 1) * pageSize }),
      countBookmarks(input),
    ]);
    return { ok: true as const, items, total, page, pageSize };
  }, { scope: "collection", fallbackMessage: "加载失败，请稍后重试" });

  return readResponse(result);
}
