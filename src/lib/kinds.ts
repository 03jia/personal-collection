export const collectionKinds = ["site", "skill", "prompt", "term"] as const;

export type CollectionKind = (typeof collectionKinds)[number];

export const COLLECTION_PAGE_SIZE = 15;
export const COLLECTION_MEMORY_LIMIT = 2_000;
export const SITE_PREVIEW_SIZE = 4;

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
  term: {
    label: "术语",
    title: "AI 术语库",
    route: "/ai/terms",
    description: "沉淀专业术语与口语反查词典，勾选即可组合专业 AI 指令。",
  },
};

export function isCollectionKind(value: string): value is CollectionKind {
  return collectionKinds.includes(value as CollectionKind);
}
