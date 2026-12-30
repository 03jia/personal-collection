"use client";

import { useState } from "react";
import { HoverMenu } from "@/components/hover-menu";
import { ListTodoIcon, NotebookPenIcon } from "@/components/icons";
import { TagPill } from "@/components/tag-pill";
import type { MemoViewFilter } from "@/features/memos/schema";
import { cn } from "@/lib/utils";
import type { MemoTag, MemoTagType } from "@/server/db/memos";

/**
 * 随记顶部「标签 ▾」：与网站 / AI 共用统一的 .tag-menu + TagPill 胶囊面板；
 * 「全部」视图顶部提供 笔记 / 待办 分类切换，选中具体标签后关闭。
 */
export function MemoTagNavMenu(props: {
  tags: MemoTag[];
  view: MemoViewFilter;
  tag: string | null;
  tagType?: MemoTagType;
  onSelect: (name: string | undefined, type: MemoTagType) => void;
  onManage: (type: MemoTagType) => void;
}) {
  return (
    <HoverMenu
      label="标签"
      ariaLabel="标签"
      buttonGroup
      align="end"
      // 视图胶囊已占用选中背景；标签筛选只用文字强调，避免两个共享 layoutId 同时出现。
      triggerClassName={props.tag ? "is-filtered" : undefined}
    >
      {({ close }) => (
        <MemoTagMenuBody
          key={`${props.view}:${props.tagType ?? ""}`}
          {...props}
          close={close}
        />
      )}
    </HoverMenu>
  );
}

function MemoTagMenuBody({
  tags: allTags,
  view,
  tag,
  tagType,
  onSelect,
  onManage,
  close,
}: {
  tags: MemoTag[];
  view: MemoViewFilter;
  tag: string | null;
  tagType?: MemoTagType;
  onSelect: (name: string | undefined, type: MemoTagType) => void;
  onManage: (type: MemoTagType) => void;
  close: () => void;
}) {
  const scopedType =
    view === "note" ? "note" : view === "inbox" || view === "done" ? "todo" : undefined;
  const noteCount = allTags.filter(
    (item) =>
      item.type === "note" &&
      (item.count > 0 || (item.name === tag && (!tagType || tagType === "note"))),
  ).length;
  const todoCount = allTags.filter(
    (item) =>
      item.type === "todo" &&
      (item.count > 0 || (item.name === tag && (!tagType || tagType === "todo"))),
  ).length;
  const [selectedType, setSelectedType] = useState<MemoTagType>(
    tagType ?? (noteCount > 0 ? "note" : "todo"),
  );
  const type = scopedType ?? selectedType;
  const label = type === "note" ? "笔记标签" : "待办标签";
  const activeType = scopedType ?? tagType;
  const active = !activeType || activeType === type ? (tag ?? undefined) : undefined;
  const visible = allTags.filter(
    (item) => item.type === type && (item.count > 0 || item.name === active),
  );

  function select(name?: string) {
    onSelect(name, type);
    close();
  }

  return (
    <div role="group" data-button-group="" aria-label="随记标签列表" className="tag-menu">
      {!scopedType && (
        <div className="memo-tag-categories mb-2" role="group" aria-label="标签分类">
          {(
            [
              ["note", "笔记", NotebookPenIcon, noteCount],
              ["todo", "待办", ListTodoIcon, todoCount],
            ] as const
          ).map(([category, name, Icon, count]) => (
            <button
              key={category}
              type="button"
              className={cn("memo-tag-category", type === category && "is-selected")}
              aria-label={`${name}标签`}
              aria-pressed={type === category}
              onClick={() => setSelectedType(category)}
            >
              <Icon size={13} />
              <span>{name}</span>
              <span className="memo-tag-count">{count}</span>
            </button>
          ))}
        </div>
      )}

      {visible.length === 0 ? (
        <p className="cascade-status">
          记录{type === "note" ? "笔记" : "待办"}时添加标签，方便以后查找。
        </p>
      ) : (
        <div className="tag-menu-grid scroll-area" role="group" aria-label={`${label}筛选`}>
          {visible.map((item) => {
            const selected = active === item.name;
            return (
              <TagPill
                key={item.name}
                variant="filter"
                label={item.name}
                count={item.count}
                active={selected}
                ariaLabel={`筛选随记标签 ${item.name}`}
                className="tag-menu-item"
                onClick={() => select(selected ? undefined : item.name)}
              />
            );
          })}
        </div>
      )}

      <div className="tag-menu-foot">
        {active && (
          <button type="button" onClick={() => select(undefined)}>
            清除筛选
          </button>
        )}
        <button
          type="button"
          aria-label={`管理${label}`}
          onClick={() => {
            close();
            onManage(type);
          }}
        >
          管理标签
        </button>
      </div>
    </div>
  );
}
