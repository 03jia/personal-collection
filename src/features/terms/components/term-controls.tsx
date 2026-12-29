"use client";

import { toast } from "sonner";
import { CheckIcon, CopyIcon, PenIcon, PlusIcon, TrashIcon } from "@/components/icons";
import { TagPill } from "@/components/tag-pill";
import { notifyFailure } from "@/lib/action-feedback";
import { copyText } from "@/lib/clipboard";
import type { Bookmark } from "@/server/db/bookmarks";

export type TermControls = {
  chosen: ReadonlyMap<string, Bookmark>;
  onChoose: (term: Bookmark) => void;
  onRead: (id: string) => void;
  onEdit: (term: Bookmark) => void;
  onDelete: (term: Bookmark) => void;
  onTag: (tag: string) => void;
};

export async function copyInstruction(text: string, message = "已复制指令") {
  if (await copyText(text)) toast.success(message);
  else notifyFailure({ message: "复制失败，请手动选择文本复制" });
}

export function TermTags({ term, onTag, compact }: {
  term: Bookmark;
  onTag: TermControls["onTag"];
  compact?: boolean;
}) {
  if (!term.tags.length) return null;
  return <div className="term-tags">
    {(compact ? term.tags.slice(0, 3) : term.tags).map(tag =>
      <TagPill key={tag} variant={compact ? "meta" : "detail"} label={tag}
        ariaLabel={`筛选标签 ${tag}`} onClick={() => onTag(tag)} />)}
    {compact && term.tags.length > 3 && <span className="pc-tag-overflow">+{term.tags.length - 3}</span>}
  </div>;
}

export function TermActions({ term, controls, mode }: {
  term: Bookmark;
  controls: TermControls;
  mode: "list" | "flip" | "reader";
}) {
  const selected = controls.chosen.has(term.id);
  return <>
    <button type="button" className={`btn btn-sm ${mode === "list" ? "btn-secondary" : "btn-primary"}`}
      onClick={() => copyInstruction(term.note ?? "")}>
      <CopyIcon />复制指令
    </button>
    <button type="button" className={`btn btn-sm ${selected ? "btn-secondary" : "btn-ghost"}`}
      aria-pressed={selected} onClick={() => controls.onChoose(term)}>
      {selected ? <CheckIcon /> : <PlusIcon />}{selected ? "已加入" : "加入组合"}
    </button>
    {mode === "flip" ? <button type="button" className="btn btn-ghost btn-sm ml-auto" aria-haspopup="dialog"
      onClick={() => controls.onRead(term.id)}>完整详情</button> : <>
      <button type="button" className="icon-button ml-auto" title="编辑" aria-label={`编辑 ${term.title}`}
        onClick={() => controls.onEdit(term)}><PenIcon size={16} /></button>
      <button type="button" className="icon-button hover:text-accent" title="删除" aria-label={`删除 ${term.title}`}
        onClick={() => controls.onDelete(term)}><TrashIcon size={16} /></button>
    </>}
  </>;
}
