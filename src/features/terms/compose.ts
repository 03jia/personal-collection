import { parseTermMeta } from "@/lib/term-meta";
import type { Bookmark } from "@/server/db/bookmarks";

export const COMPOSE_TEMPLATES = {
  perf: {
    label: "性能优化专项",
    instruction: "请复现用户感受到的性能问题，测量关键路径，针对有证据的瓶颈提出改进方案并验证效果。",
  },
  ui: {
    label: "UI 视觉与交互走查",
    instruction: "请逐步走查核心任务，检查视觉层级、响应式布局、键盘可达性和异常状态，给出可复现问题与验收方法。",
  },
  review: {
    label: "代码质量与工程审查",
    instruction: "请审查代码的正确性、可维护性和测试覆盖。按严重程度列出问题，附具体位置、触发条件、修复建议和回归用例。",
  },
  general: {
    label: "通用专业需求表达",
    instruction: "请结合目标和约束理解下面的需求，说明适用条件，给出可执行的步骤和可验证的验收标准。",
  },
} as const;

export type ComposeTemplateKey = keyof typeof COMPOSE_TEMPLATES;
type ComposeOptions = {
  template: ComposeTemplateKey;
  includeDiscipline?: boolean;
  includeCaution: boolean;
  customContext?: string;
};

const discipline = "先建立基线，再定位真实瓶颈，按收益与风险排序，分批实施，量化前后差异，完成回归测试，并如实说明优化带来的代价。";

function shorten(value: string, max: number) {
  if (value.length <= max) return value;
  return value.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, "") + "…";
}

export function composeTermsPrompt(terms: Bookmark[], options: ComposeOptions) {
  const { label, instruction } = COMPOSE_TEMPLATES[options.template];
  const title = shorten([label, ...terms.map(term => term.title)].join(" · "), 120);
  const tags = [...new Set(terms.flatMap(term => term.tags).map(tag => tag.trim())
    .filter(tag => tag && tag.length <= 20))].slice(0, 8);
  const lines = terms.map((term, index) => {
    const { en, caution } = parseTermMeta(term.meta);
    const name = en ? `${term.title}（${en}）` : term.title;
    const warning = options.includeCaution && caution ? `\n   注意事项：${caution}` : "";
    return `${index + 1}. ${name}：${term.note || term.summary || ""}${warning}`;
  });
  const context = options.customContext?.trim();
  const header = [instruction, context && "任务背景：" + context].filter(Boolean).join("\n\n");
  // 给工程纪律保留空间，过长时明确标记，避免保存到 Prompts 时校验失败。
  const footer = options.includeDiscipline === false ? "" : "\n\n工程执行纪律\n" + discipline;
  const content = [header, ...lines].join("\n\n");
  const notice = "\n（内容过长，部分指令已省略，请减少选词或缩短背景。）";
  const limit = 20_000 - footer.length;
  const body = (content.length > limit ? shorten(content, limit - notice.length) + notice : content) + footer;
  return { title, body, tags };
}
