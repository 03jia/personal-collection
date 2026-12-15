import { z } from "zod";
import { isSafeGithubRepository, isSafeSkillId, isSafeSkillUrl, isSafeSource } from "@/lib/skill-url";

export const collectionKinds = ["site", "skill", "prompt"] as const;

export type CollectionKind = (typeof collectionKinds)[number];

export const COLLECTION_PAGE_SIZE = 15;
export const COLLECTION_MEMORY_LIMIT = 2_000;

export const collectionKindMeta: Record<
  CollectionKind,
  { label: string; title: string; route: string; description: string }
> = {
  site: {
    label: "网站",
    title: "网站收藏",
    route: "/sites",
    description: "把值得回看的网页收在一处，自动读取标题、摘要与封面。",
  },
  skill: {
    label: "Skills",
    title: "Skills 收藏",
    route: "/ai/skills",
    description: "从 skills.sh 发现技能，保存安装命令、仓库与 SKILL.md 快照。",
  },
  prompt: {
    label: "Prompts",
    title: "Prompts 收藏",
    route: "/ai/prompts",
    description: "沉淀常用 AI 提示词，支持 Markdown 预览与一键复制。",
  },
};

export function isCollectionKind(value: string): value is CollectionKind {
  return collectionKinds.includes(value as CollectionKind);
}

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
