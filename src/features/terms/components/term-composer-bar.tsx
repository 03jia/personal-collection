"use client";

import type { Bookmark } from "@/server/db/bookmarks";
import { ChevronIcon } from "@/components/icons";

export function TermComposerBar({ terms, onClear, onCompose }: {
  terms: Bookmark[];
  onClear: () => void;
  onCompose: () => void;
}) {
  return <aside className="term-composer-bar" aria-label="已选术语">
    <span className="shrink-0 text-sm font-medium" aria-live="polite">已选 {terms.length}</span>
    <span className="hidden truncate text-sm text-muted sm:block">
      {terms.slice(0, 3).map(term => term.title).join(" · ")}{terms.length > 3 && "…"}
    </span>
    <button className="btn btn-ghost btn-sm ml-auto" type="button" onClick={onClear}>清空</button>
    <button className="btn btn-primary btn-sm" type="button" onClick={onCompose} aria-haspopup="dialog">
      组合生成 Prompt<ChevronIcon />
    </button>
  </aside>;
}
