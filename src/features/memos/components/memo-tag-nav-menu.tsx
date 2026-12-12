"use client";

import { HoverMenu } from "@/components/hover-menu";
import type { MemoViewFilter } from "@/features/memos/schema";
import type { MemoTag, MemoTagType } from "@/server/db/memos";
import { MemoSidebarTags } from "./memo-sidebar-tags";

/**
 * 随记顶部「标签 ▾」（布局重构步骤 6）：笔记 / 待办两类标签、筛选与管理入口，
 * 内容沿用 MemoSidebarTags；选中具体标签后关闭，切换类别与打开管理弹窗时保持打开。
 */
export function MemoTagNavMenu({ tags, view, tag, tagType, onSelect, onManage }: {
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
      align="end"
      // 视图胶囊已占用选中背景；标签筛选只用文字强调，避免两个共享 layoutId 同时出现。
      triggerClassName={tag ? "is-filtered" : undefined}
    >
      {({ close }) => (
        <div className="memo-tag-menu">
          <MemoSidebarTags
            tags={tags}
            view={view}
            tag={tag ?? undefined}
            tagType={tagType}
            onSelect={onSelect}
            onManage={onManage}
            onNavigate={() => close()}
          />
        </div>
      )}
    </HoverMenu>
  );
}
