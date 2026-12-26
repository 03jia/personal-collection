"use client";

import { parseTermMeta } from "@/lib/term-meta";
import type { Bookmark, Folder } from "@/server/db/bookmarks";
import { TermActions, TermTags, type TermControls } from "./term-controls";

export function TermList({ items, folders, controls, selecting, selected, onToggle }: {
  items: Bookmark[];
  folders: Folder[];
  controls: TermControls;
  selecting: boolean;
  selected: Set<string>;
  onToggle: (id: string) => void;
}) {
  const names = new Map(folders.map(folder => [folder.id, folder.name]));
  return <ul className="prompt-grid" aria-label="术语列表">
    {items.map(term => {
      const { en } = parseTermMeta(term.meta);
      return <li className="prompt-card term-paper" key={term.id} data-selected={selected.has(term.id)}>
        <div className="prompt-card-top">
          {selecting && <label className="prompt-check">
            <input type="checkbox" aria-label={`选择 ${term.title}`} checked={selected.has(term.id)}
              onChange={() => onToggle(term.id)} />
          </label>}
          <button type="button" className="prompt-open" aria-label={`查看术语：${term.title}`}
            aria-haspopup="dialog" onClick={() => controls.onRead(term.id)}>
            <span className="flex items-start justify-between gap-2">
              <span className="term-name line-clamp-2">{term.title}</span>
              <span className="term-badge truncate">{names.get(term.folderId ?? "") ?? "未分类"}</span>
            </span>
            {en && <span className="term-en block truncate">{en}</span>}
            <span className="mt-3 line-clamp-3 text-sm leading-relaxed">{term.summary}</span>
            <span className="mt-2 line-clamp-2 text-sm text-muted">{term.note}</span>
          </button>
        </div>
        <TermTags term={term} onTag={controls.onTag} compact />
        <div className="term-actions mt-auto"><TermActions term={term} controls={controls} mode="list" /></div>
      </li>;
    })}
  </ul>;
}
