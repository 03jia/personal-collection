import { z } from "zod";
import { isSafeGithubRepository, isSafeSkillId, isSafeSkillUrl, isSafeSource } from "@/lib/skill-url";

export const skillMetaSchema = z.object({
  source: z.string().max(120).refine(isSafeSource),
  skillId: z.string().max(120).refine(isSafeSkillId),
  repository: z.string().max(500).refine(isSafeGithubRepository).optional(),
  installCommand: z.string().max(500).optional(),
  installs: z.number().int().nonnegative().optional(),
  stars: z.string().max(40).optional(),
  firstSeen: z.string().max(40).optional(),
  summary: z.string().max(5000).optional(),
  skillMd: z.string().max(200_000).optional(),
  detailUrl: z.string().max(500).refine(isSafeSkillUrl),
  snapshotAt: z.string().max(40),
  partial: z.boolean().optional(),
});

export type SkillMeta = z.infer<typeof skillMetaSchema>;

export function parseSkillMeta(meta: Record<string, unknown>): SkillMeta | null {
  const parsed = skillMetaSchema.safeParse(meta);
  return parsed.success ? parsed.data : null;
}
