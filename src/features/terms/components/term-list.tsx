"use client";

import { useMemo } from "react";
import { keywordMatcher } from "@/lib/keyword-matcher";
import { parseTermMeta } from "@/lib/term-meta";
import type { Bookmark, Folder } from "@/server/db/bookmarks";
import { termMatchHint } from "../match-hint";
import { TermActions, TermTags, type TermControls } from "./term-controls";

export function TermList({ items, folders, query, controls, selecting, selected, onToggle }: {
  items: Bookmark[];
  folders: Folder[];
  query: string;
  controls: TermControls;
  selecting: boolean;
  selected: Set<string>;
  onToggle: (id: string) => void;
}) {
  const names = useMemo(() => new Map(folders.map(folder => [folder.id, folder.name])), [folders]);
  const matches = useMemo(() => query ? keywordMatcher(query) : null, [query]);
  return <ul className="list-panel term-list" aria-label="术语列表">
    {items.map(term => {
      const meta = parseTermMeta(term.meta);
      const hint = matches && termMatchHint(term, meta, matches);
      const content = <>
        <span className="term-identity">
          <span className="term-name line-clamp-2">{term.title}</span>
          {meta.en && <span className="term-en block truncate">{meta.en}</span>}
        </span>
        <span className="term-badge truncate">{names.get(term.folderId ?? "") ?? "未分类"}</span>
        <span className="min-w-0 text-sm">
          <span className="line-clamp-2">{term.summary}</span>
          {hint && <span className="block truncate text-xs text-muted" title={hint}>{hint}</span>}
        </span>
      </>;
      return <li className="term-row" key={term.id} data-selected={selected.has(term.id)}>
        {selecting ? <label className="term-option">
          <input type="checkbox" aria-label={`选择 ${term.title}`} checked={selected.has(term.id)}
            onChange={() => onToggle(term.id)} />
          <span className="term-record">{content}</span>
        </label> : <>
          <div className="term-info">
            <button type="button" className="term-record" aria-label={`查看术语：${term.title}`}
              aria-haspopup="dialog" onClick={() => controls.onRead(term.id)}>{content}</button>
            <TermTags term={term} onTag={controls.onTag} compact />
          </div>
          <div className="term-actions"><TermActions term={term} controls={controls} mode="list" /></div>
        </>}
      </li>;
    })}
  </ul>;
}
