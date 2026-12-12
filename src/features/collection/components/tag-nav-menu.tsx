"use client";

import { HoverMenu } from "@/components/hover-menu";

/** 顶部「标签 ▾」：全部标签与条数，点击筛选、再点取消；底部清除筛选与管理入口。 */
export function TagNavMenu({ tags, current, active, onTag, onManage }: {
  tags: { name: string; count: number }[];
  current: string | null;
  active: boolean;
  onTag: (name: string | null) => void;
  onManage?: () => void;
}) {
  return (
    <HoverMenu label="标签" ariaLabel="标签" active={active} align="start">
      {({ close }) => (
        <div role="menu" aria-label="标签列表" className="tag-menu">
          {tags.length === 0 ? (
            <p className="cascade-status">还没有标签，新增收藏时可以添加。</p>
          ) : (
            <div className="tag-menu-grid scroll-area">
              {tags.map((item) => {
                const selected = current === item.name;
                return (
                  <button
                    key={item.name}
                    type="button"
                    role="menuitem"
                    aria-label={`筛选标签 ${item.name}`}
                    aria-current={selected ? "true" : undefined}
                    data-active={selected || undefined}
                    title={item.name}
                    className="tag-menu-item"
                    onClick={() => {
                      onTag(selected ? null : item.name);
                      close();
                    }}
                  >
                    <span className="min-w-0 truncate">#{item.name}</span>
                    <span className="tag-menu-count">{item.count}</span>
                  </button>
                );
              })}
            </div>
          )}
          {(current || onManage) && (
            <div className="tag-menu-foot">
              {current && (
                <button type="button" role="menuitem" onClick={() => { onTag(null); close(); }}>
                  清除筛选
                </button>
              )}
              {onManage && tags.length > 0 && (
                <button type="button" role="menuitem" onClick={() => { close(); onManage(); }}>
                  管理标签
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </HoverMenu>
  );
}
