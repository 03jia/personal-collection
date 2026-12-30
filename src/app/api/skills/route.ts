import { z } from "zod";
import { guard } from "@/features/collection/action-guard";
import { fetchSkillDetail, searchSkills, SkillsError } from "@/features/skills/skills";
import { SKILL_SEARCH_MAX, validSkillQuery } from "@/features/skills/search";
import { skillMetaSchema } from "@/lib/skill-meta";
import { readInput, readResponse } from "@/lib/read-api";
import { isSafeSkillId, isSafeSource } from "@/lib/skill-url";
import { consumeFetchQuota, FETCH_QUOTA_MESSAGE } from "@/server/auth/rate-limit";
import { requireUser } from "@/server/auth/session";
import { findBookmarkByExternalId, getBookmark } from "@/server/db/bookmarks";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const operationSchema = z.object({
  op: z.enum(["search", "detail", "save-state", "saved-detail"]),
  expectedUserId: z.string().uuid(),
});
const searchSchema = z.object({ query: z.string().trim().refine(validSkillQuery) });
const identifierSchema = z.object({
  source: z.string().max(120).refine(isSafeSource),
  skillId: z.string().max(120).refine(isSafeSkillId),
});
const detailSchema = identifierSchema.extend({ force: z.boolean().optional() });
const savedDetailSchema = z.object({ id: z.string().uuid() });

export async function GET(request: Request) {
  const result = await guard(async () => {
    const user = await requireUser();
    const input = readInput(request);
    const operation = operationSchema.safeParse(input);
    if (!operation.success) return { ok: false, message: "读取参数不合法" };
    if (operation.data.expectedUserId !== user.id) throw new Error("ACCOUNT_CHANGED");

    switch (operation.data.op) {
      case "search": {
        const parsed = searchSchema.safeParse(input);
        if (!parsed.success) return { ok: false, message: `请输入 2–${SKILL_SEARCH_MAX} 个字符` };
        if (!(await consumeFetchQuota(user.id))) return { ok: false, message: FETCH_QUOTA_MESSAGE };

        try {
          return { ok: true, results: await searchSkills(parsed.data.query) };
        } catch (error) {
          return {
            ok: false,
            message: error instanceof SkillsError ? error.message : "skills.sh 暂不可用，可稍后重试",
          };
        }
      }
      case "detail": {
        const parsed = detailSchema.safeParse(input);
        if (!parsed.success) return { ok: false, message: "技能标识不合法" };
        if (!(await consumeFetchQuota(user.id))) return { ok: false, message: FETCH_QUOTA_MESSAGE };

        const { source, skillId, force } = parsed.data;
        try {
          return { ok: true, detail: await fetchSkillDetail(source, skillId, { force }) };
        } catch (error) {
          return {
            ok: false,
            message: error instanceof SkillsError ? error.message : "详情读取失败，可稍后重试",
          };
        }
      }
      case "save-state": {
        const parsed = identifierSchema.safeParse(input);
        if (!parsed.success) return { ok: true, existing: null };
        const { source, skillId } = parsed.data;
        const item = await findBookmarkByExternalId(user.id, "skill", `${source}/${skillId}`);
        return {
          ok: true,
          existing: item
            ? { id: item.id, folderId: item.folderId, tags: item.tags, note: item.note }
            : null,
        };
      }
      case "saved-detail": {
        const parsed = savedDetailSchema.safeParse(input);
        if (!parsed.success) return { ok: false, message: "条目不存在" };

        const item = await getBookmark(user.id, "skill", parsed.data.id);
        if (!item || item.kind !== "skill") return { ok: false, message: "条目不存在" };
        const markdown = skillMetaSchema.shape.skillMd.safeParse(item.meta.skillMd);
        return {
          ok: true,
          skillMd: (markdown.success ? markdown.data : undefined) ?? null,
          updatedAt: item.updatedAt,
        };
      }
    }
  }, { scope: "skills" });

  return readResponse(result);
}
