import { z } from "zod";

export const collectionKinds = ["site", "skill", "model"] as const;

export type CollectionKind = (typeof collectionKinds)[number];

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
    route: "/skills",
    description: "从 skills.sh 发现技能，保存安装命令、仓库与 SKILL.md 快照。",
  },
  model: {
    label: "AI 模型",
    title: "AI 模型收藏",
    route: "/models",
    description: "收拢常用 AI 模型的提供方、上下文长度、价格与文档链接。",
  },
};

export function isCollectionKind(value: string): value is CollectionKind {
  return collectionKinds.includes(value as CollectionKind);
}

export const skillMetaSchema = z.object({
  source: z.string(),
  skillId: z.string(),
  repository: z.string().optional(),
  installCommand: z.string().optional(),
  installs: z.number().optional(),
  stars: z.string().optional(),
  firstSeen: z.string().optional(),
  summary: z.string().optional(),
  skillMd: z.string().optional(),
  detailUrl: z.string(),
  snapshotAt: z.string(),
  partial: z.boolean().optional(),
});

export type SkillMeta = z.infer<typeof skillMetaSchema>;

export function parseSkillMeta(meta: Record<string, unknown>): SkillMeta | null {
  const parsed = skillMetaSchema.safeParse(meta);
  return parsed.success ? parsed.data : null;
}

export const modelMetaSchema = z.object({
  provider: z.string().max(80).optional(),
  contextWindow: z.number().int().positive().optional(),
  pricing: z.string().max(120).optional(),
});

export type ModelMeta = z.infer<typeof modelMetaSchema>;

export function parseModelMeta(meta: Record<string, unknown>): ModelMeta | null {
  const parsed = modelMetaSchema.safeParse(meta);
  return parsed.success ? parsed.data : null;
}
