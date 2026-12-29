import type { keywordMatcher } from "@/lib/keyword-matcher";
import type { TermMeta } from "@/lib/term-meta";
import type { Bookmark } from "@/server/db/bookmarks";

/** 词名和摘要都没有命中时，补充实际匹配的字段。 */
export function termMatchHint(term: Bookmark, meta: TermMeta, matches: ReturnType<typeof keywordMatcher>) {
  if (matches(term.title) || matches(meta.en) || matches(term.summary) || term.tags.slice(0, 3).some(matches)) return;
  const fields = [
    ["别名", meta.aliases?.find(matches)], ["标签", term.tags.find(matches)], ["适用场景", meta.whenToUse],
    ["注意事项", meta.caution], ["案例", meta.example], ["相关术语", meta.related?.find(matches)], ["指令", term.note],
  ];
  const match = fields.find(([, value]) => matches(value));
  if (match) return match.join(" · ");
}
