"use client";

import { useState } from "react";
import { ChevronIcon, HashIcon, ListTodoIcon, NotebookPenIcon, TagsIcon } from "@/components/icons";
import { SidebarTagsDialog } from "@/features/collection/components/sidebar-tags-dialog";
import { cn } from "@/lib/utils";
import type { MemoTag, MemoTagType } from "@/server/db/memos";
import type { MemoViewFilter } from "../schema";

type Props = {
  tags: MemoTag[];
  view: MemoViewFilter;
  tag?: string;
  tagType?: MemoTagType;
  onSelect: (name: string | undefined, type: MemoTagType) => void;
  onManage: (type: MemoTagType) => void;
  onNavigate?: () => void;
};

export function MemoSidebarTags(props: Props) {
  return <MemoTagGroup key={`${props.view}:${props.tagType ?? ""}`} {...props} />;
}

function MemoTagGroup({ tags: allTags, view, tag, tagType, onSelect, onManage, onNavigate }: Props) {
  const scopedType = view === "note" ? "note" : view === "inbox" || view === "done" ? "todo" : undefined;
  const [selectedType, setSelectedType] = useState<MemoTagType>(tagType ?? "note");
  const [expanded, setExpanded] = useState(true);
  const [allOpen, setAllOpen] = useState(false);
  const type = scopedType ?? selectedType;
  const label = type === "note" ? "笔记标签" : "待办标签";
  const activeType = scopedType ?? tagType;
  const active = !activeType || activeType === type ? tag : undefined;
  const tags = allTags.filter((item) => item.type === type && (item.count > 0 || item.name === active));
  const visible = tags.slice(0, 8);
  if (active && !visible.some((item) => item.name === active)) visible.splice(7, 1, tags.find((item) => item.name === active) ?? { type, name: active, count: 0 });

  function select(name?: string) { onSelect(name, type); onNavigate?.(); }
  return (
    <section className="memo-sidebar-tag-group mt-4 border-t border-border pt-3">
      <div className="flex items-center gap-1">
        <button type="button" className="side-group min-h-9 min-w-0 flex-1" aria-expanded={expanded} aria-label={`${expanded ? "收起" : "展开"}${label}`} onClick={() => setExpanded(!expanded)}>
          <span className="section-label flex items-center gap-2"><TagsIcon size={14} />{scopedType ? label : "标签"}{scopedType && <span className="memo-tag-count">{tags.length}</span>}</span>
          <ChevronIcon size={12} className={cn("transition-transform", expanded && "rotate-90")} />
        </button>
        <button type="button" className="memo-tag-manage btn btn-ghost btn-sm shrink-0" aria-label={`管理${label}`} onClick={() => { onManage(type); onNavigate?.(); }}>管理</button>
      </div>
      {!scopedType && <div className="memo-tag-categories" role="group" aria-label="标签分类">
        {(["note", "todo"] as const).map((category) => {
          const Icon = category === "note" ? NotebookPenIcon : ListTodoIcon;
          const name = category === "note" ? "笔记" : "待办";
          const count = allTags.filter((item) => item.type === category && (item.count > 0 || item.name === tag && (!activeType || activeType === category))).length;
          return <button key={category} type="button" className={cn("memo-tag-category", type === category && "is-selected")}
            aria-label={`${name}标签`} aria-pressed={type === category}
            onClick={() => { setSelectedType(category); setExpanded(true); setAllOpen(false); }}>
            <Icon size={14} /><span>{name}</span><span className="memo-tag-count">{count}</span>
          </button>;
        })}
      </div>}
      <div role="group" aria-label={`${label}筛选`} className="memo-tag-index">
        {(expanded ? visible : visible.filter((item) => item.name === active)).map((item) => (
          <button key={item.name} type="button" className={cn("memo-index-tag", active === item.name && "is-selected")}
            aria-label={`筛选随记标签 ${item.name}`} aria-pressed={active === item.name} title={item.name} onClick={() => select(active === item.name ? undefined : item.name)}>
            <HashIcon size={14} /><span className="memo-tag-name">{item.name}</span><span className="memo-tag-count">{item.count}</span>
          </button>
        ))}
      </div>
      {expanded && (tags.length > 8 ? <button type="button" className="memo-tag-manage mt-2 min-h-9 px-2 text-left text-[12px] text-muted transition-colors hover:text-ink" onClick={() => setAllOpen(true)}>查看全部 {tags.length} 个{label}</button>
        : tags.length ? null
        : <p className="px-2 text-[12px] leading-relaxed text-muted">记录{type === "note" ? "笔记" : "待办"}时添加标签，方便以后查找。</p>)}
      {allOpen && <SidebarTagsDialog title={`全部${label}`} tags={tags} active={active ?? null} onSelect={(name) => select(name ?? undefined)} onClose={() => setAllOpen(false)} />}
    </section>
  );
}
