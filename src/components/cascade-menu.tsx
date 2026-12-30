"use client";

import { useEffect, useRef, useState } from "react";
import * as m from "motion/react-m";
import { ChevronIcon, ChevronLeftIcon } from "@/components/icons";
import { focusFirstMenuItem, moveMenuFocus } from "@/components/hover-menu";
import { springSnappy } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** 在某一项上停留多久后展开它的下一级。 */
export const CASCADE_HOVER_DELAY = 80;

export type CascadeLevel = {
  items: CascadeItem[];
  loading?: boolean;
  error?: string | null;
  /** 加载完成且没有任何项时的提示。 */
  empty?: string;
  /** 列底部的附加内容，如「加载更多」。 */
  footer?: React.ReactNode;
};

export type CascadeItem = {
  id: string;
  label: string;
  icon?: React.ReactNode;
  /** 右侧元数据，如条数。 */
  meta?: React.ReactNode;
  active?: boolean;
  /** 叶子链接：新标签打开。 */
  href?: string;
  /** 点击执行（如进入文件夹）。与 submenu 可同时存在：悬停 / → 展开，点击进入。 */
  onSelect?: () => void;
  /** 下一级；每次渲染调用，读取调用方最新的数据与加载状态。 */
  submenu?: () => CascadeLevel;
  /** 第一次展开到这一项时调用，用于懒加载下一级。 */
  onExpand?: () => void;
  /** 行内操作（如 ⋯ 菜单），悬停或聚焦时显示。 */
  actions?: React.ReactNode;
};

type Column = { level: CascadeLevel; parent: CascadeItem | null };

function resolveColumns(root: CascadeLevel, path: string[]): Column[] {
  const columns: Column[] = [{ level: root, parent: null }];
  for (const id of path) {
    const item = columns[columns.length - 1].level.items.find((entry) => entry.id === id);
    if (!item?.submenu) break;
    columns.push({ level: item.submenu(), parent: item });
  }
  return columns;
}

function LevelStatus({ level }: { level: CascadeLevel }) {
  const message = level.loading ? "加载中…" : level.error || (level.items.length === 0 && level.empty);
  return (
    <>
      {message && (
        <div role="menuitem" aria-disabled="true">
          <p className={cn("cascade-status", level.error && "is-error")} role={level.error ? "alert" : "status"}>
            {message}
          </p>
        </div>
      )}
      {level.footer}
    </>
  );
}

/**
 * 多级级联菜单。桌面：各级向右并排展开（悬停 / 方向键）；手机：单列逐级下钻，带返回。
 * 数据由调用方提供，本组件只管展开路径、焦点与呈现。
 */
export function CascadeMenu({
  root,
  ariaLabel,
  compact = false,
  onDone,
  header,
}: {
  root: CascadeLevel;
  ariaLabel: string;
  compact?: boolean;
  /** 选中某项后调用（通常用于关闭浮层）。 */
  onDone?: () => void;
  header?: React.ReactNode;
}) {
  const [path, setPath] = useState<string[]>([]);
  const pathRef = useRef(path);
  pathRef.current = path;
  const columns = resolveColumns(root, path);
  const containerRef = useRef<HTMLDivElement>(null);
  const columnsRef = useRef<HTMLDivElement>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingFocus = useRef<{ depth: number; id?: string } | null>(null);
  const shownColumns = useRef(1);

  useEffect(() => () => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
  }, []);

  // 展开后把焦点放到目标列；新列出现时滚到最右。
  useEffect(() => {
    if (columnsRef.current && columns.length > shownColumns.current) {
      columnsRef.current.scrollLeft = columnsRef.current.scrollWidth;
    }
    shownColumns.current = columns.length;

    const target = pendingFocus.current;
    if (!target) return;
    const column = containerRef.current?.querySelector<HTMLElement>(`[data-depth="${target.depth}"]`);
    if (!column) return;
    pendingFocus.current = null;
    if (target.id) {
      Array.from(column.querySelectorAll<HTMLElement>("[data-cascade-id]"))
        .find((element) => element.dataset.cascadeId === target.id)
        ?.focus();
    } else {
      focusFirstMenuItem(column);
    }
  });

  function columnAt(depth: number) {
    return containerRef.current?.querySelector<HTMLElement>(`[data-depth="${depth}"]`) ?? null;
  }

  function expand(depth: number, item: CascadeItem) {
    if (pathRef.current[depth] === item.id) return;
    item.onExpand?.();
    setPath((prev) => (prev[depth] === item.id ? prev : [...prev.slice(0, depth), item.id]));
  }

  function collapseFrom(depth: number) {
    setPath((prev) => (prev.length > depth ? prev.slice(0, depth) : prev));
  }

  function select(item: CascadeItem) {
    item.onSelect?.();
    onDone?.();
  }

  function onItemClick(event: React.MouseEvent<HTMLButtonElement>, item: CascadeItem, depth: number) {
    const fromKeyboard = event.detail === 0;
    if (compact && item.submenu) {
      pendingFocus.current = fromKeyboard ? { depth: depth + 1 } : null;
      if (!fromKeyboard) event.currentTarget.blur();
      expand(depth, item);
      return;
    }
    if (item.onSelect) {
      select(item);
      return;
    }
    if (item.submenu) {
      if (fromKeyboard) {
        pendingFocus.current = { depth: depth + 1 };
        if (pathRef.current[depth] === item.id) focusFirstMenuItem(columnAt(depth + 1));
        else expand(depth, item);
      } else {
        pendingFocus.current = null;
        expand(depth, item);
      }
    }
  }

  function onItemKeyDown(event: React.KeyboardEvent<HTMLElement>, item: CascadeItem, depth: number, parent: CascadeItem | null) {
    if (!compact && event.key === "ArrowRight" && item.submenu) {
      event.preventDefault();
      if (pathRef.current[depth] === item.id) {
        focusFirstMenuItem(columnAt(depth + 1));
      } else {
        pendingFocus.current = { depth: depth + 1 };
        expand(depth, item);
      }
      return;
    }
    if (event.key === "ArrowLeft" && depth > 0 && parent) {
      event.preventDefault();
      pendingFocus.current = { depth: depth - 1, id: parent.id };
      collapseFrom(depth - 1);
      return;
    }
    moveMenuFocus(event);
  }

  function onRowEnter(event: React.PointerEvent, item: CascadeItem, depth: number) {
    if (event.pointerType && event.pointerType !== "mouse") return;
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    hoverTimer.current = setTimeout(() => {
      hoverTimer.current = null;
      if (item.submenu) expand(depth, item);
      else collapseFrom(depth);
    }, CASCADE_HOVER_DELAY);
  }

  function renderRow(item: CascadeItem, depth: number, parent: CascadeItem | null) {
    const hasSub = Boolean(item.submenu);
    const expanded = hasSub && path[depth] === item.id;
    const content = (
      <>
        {item.icon && <span className="cascade-icon">{item.icon}</span>}
        <span className="cascade-label">{item.label}</span>
        {item.meta !== undefined && <span className="cascade-meta">{item.meta}</span>}
        {hasSub && <ChevronIcon size={12} className="cascade-chevron" />}
      </>
    );
    const common = {
      role: "menuitem",
      "data-cascade-id": item.id,
      className: "cascade-item",
      title: item.label,
      "aria-haspopup": hasSub ? ("menu" as const) : undefined,
      "aria-expanded": hasSub && !compact ? expanded : undefined,
      onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => onItemKeyDown(event, item, depth, parent),
    };

    return (
      <div
        key={item.id}
        role="none"
        className={cn("cascade-row", expanded && !compact && "is-expanded", item.active && "is-active")}
        onPointerEnter={compact ? undefined : (event) => onRowEnter(event, item, depth)}
      >
        {item.href && !hasSub ? (
          <a
            {...common}
            href={item.href}
            target="_blank"
            rel="noopener noreferrer"
            // 等浏览器完成新标签跳转后再关闭浮层。
            onClick={() => setTimeout(() => onDone?.(), 0)}
          >
            {content}
          </a>
        ) : (
          <button type="button" {...common} onClick={(event) => onItemClick(event, item, depth)}>
            {content}
          </button>
        )}
        {item.actions && <span className="cascade-row-actions">{item.actions}</span>}
      </div>
    );
  }

  if (compact) {
    const depth = columns.length - 1;
    const { level, parent } = columns[depth];
    const grandparent = depth > 0 ? columns[depth - 1].parent : null;
    return (
      <div ref={containerRef} className="cascade is-compact">
        {header && depth === 0 && <div className="cascade-header">{header}</div>}
        {parent && (
          <div className="cascade-crumb">
            <button
              type="button"
              className="cascade-back"
              aria-label="返回上一级"
              onClick={(event) => {
                const fromKeyboard = event.detail === 0;
                pendingFocus.current = fromKeyboard ? { depth: depth - 1, id: parent.id } : null;
                if (!fromKeyboard) event.currentTarget.blur();
                collapseFrom(depth - 1);
              }}
            >
              <ChevronLeftIcon size={16} />
              <span>{grandparent?.label ?? ariaLabel}</span>
            </button>
            <span className="cascade-crumb-title">{parent.label}</span>
          </div>
        )}
        <div role="menu" aria-label={parent?.label ?? ariaLabel} data-depth={depth} className="cascade-column">
          {parent?.onSelect && (
            <div role="none" className="cascade-row is-open-row">
              <button type="button" role="menuitem" className="cascade-item" onClick={() => select(parent)} onKeyDown={moveMenuFocus}>
                <span className="cascade-label">打开「{parent.label}」</span>
              </button>
            </div>
          )}
          {level.items.map((item) => renderRow(item, depth, parent))}
          <LevelStatus level={level} />
        </div>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="cascade">
      {header && <div className="cascade-header">{header}</div>}
      <div ref={columnsRef} className="cascade-columns">
        {columns.map(({ level, parent }, depth) => (
          <m.div
            key={parent?.id ?? "root"}
            role="menu"
            aria-label={parent?.label ?? ariaLabel}
            data-depth={depth}
            className="cascade-column"
            initial={depth === 0 ? false : { opacity: 0, x: -6 }}
            animate={{ opacity: 1, x: 0 }}
            transition={springSnappy}
          >
            {level.items.map((item) => renderRow(item, depth, parent))}
            <LevelStatus level={level} />
          </m.div>
        ))}
      </div>
    </div>
  );
}
