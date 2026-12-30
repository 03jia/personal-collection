"use client";

import { createContext, useContext, useEffect, useId, useRef, useState } from "react";
import * as m from "motion/react-m";
import { ChevronDownIcon, CloseIcon } from "@/components/icons";
import { hasOpenDialog } from "@/components/dialog-layer";
import { Modal } from "@/components/modal";
import { useMediaQuery } from "@/components/use-media-query";
import { springSnappy } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** 悬停意图：停留 150ms 才打开，离开后 300ms 内回来不关闭（见 redesign-layout 需求 §4）。 */
export const HOVER_OPEN_DELAY = 150;
export const HOVER_CLOSE_DELAY = 300;

export type HoverMenuContext = {
  /** 关闭浮层；returnFocus 为 true 时焦点回到触发按钮。 */
  close: (returnFocus?: boolean) => void;
  /** 手机（<768px）以底部面板呈现。 */
  compact: boolean;
};

type OpenedBy = "hover" | "click" | "keyboard";

const MENU_KEYS = new Set(["ArrowDown", "ArrowUp", "Home", "End"]);
const FOCUS_GROUP = '[role="menu"], [data-button-group]';

/** 在当前菜单或筛选按钮组内移动焦点，不进入嵌套子菜单。 */
export function moveMenuFocus(event: React.KeyboardEvent): boolean {
  if (event.defaultPrevented || !MENU_KEYS.has(event.key)) return false;
  const active = document.activeElement as HTMLElement | null;
  const menu = active?.closest<HTMLElement>(FOCUS_GROUP);
  if (!menu) return false;
  const selector = menu.hasAttribute("data-button-group") ? "button:enabled" : '[role="menuitem"]';
  const items = Array.from(menu.querySelectorAll<HTMLElement>(selector)).filter(
    (item) => item.closest(FOCUS_GROUP) === menu && !item.matches(':disabled, [aria-disabled="true"]'),
  );
  if (items.length === 0) return false;
  event.preventDefault();
  const index = items.indexOf(active as HTMLElement);
  let next = 0;
  if (event.key === "End") next = items.length - 1;
  else if (event.key !== "Home") {
    const delta = event.key === "ArrowDown" ? 1 : -1;
    next = index < 0 ? (delta > 0 ? 0 : items.length - 1) : (index + delta + items.length) % items.length;
  }
  items[next]?.focus();
  return true;
}

export function focusFirstMenuItem(container: Element | null): void {
  container?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled), [data-button-group] button:enabled')?.focus();
}

function isMouse(event: React.PointerEvent): boolean {
  return !event.pointerType || event.pointerType === "mouse";
}

/**
 * 顶部导航里带 ▾ 的浮层入口。桌面：悬停意图打开、点击固定打开、键盘可达、点外部关闭；
 * 手机：点击打开底部面板。浮层只在打开时挂载。
 */
export function HoverMenu(props: React.ComponentProps<typeof HoverMenuTrigger>) {
  const sheet = useContext(EmbeddedMenuContext);
  return sheet ? props.children(sheet) : <HoverMenuTrigger {...props} />;
}

/** 已在统一视图抽屉内的菜单只渲染内容，共用外层 Modal 和关闭行为。 */
export const EmbeddedMenuContext = createContext<HoverMenuContext | null>(null);

function HoverMenuTrigger({
  label,
  ariaLabel,
  buttonGroup = false,
  title,
  active = false,
  align = "start",
  triggerClassName,
  panelClassName,
  children,
  onOpenChange,
}: {
  label: React.ReactNode;
  ariaLabel: string;
  /** 含可切换按钮的筛选面板使用分组语义，保留各按钮的按下状态。 */
  buttonGroup?: boolean;
  title?: string;
  active?: boolean;
  align?: "start" | "center" | "end";
  triggerClassName?: string;
  panelClassName?: string;
  children: (context: HoverMenuContext) => React.ReactNode;
  onOpenChange?: (open: boolean) => void;
}) {
  const compact = useMediaQuery("(max-width: 767px)");
  const [openedBy, setOpenedBy] = useState<OpenedBy | null>(null);
  const open = openedBy !== null;
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusOnOpen = useRef(false);
  const panelId = useId();
  const titleId = useId();
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;
  const wasOpen = useRef(false);

  useEffect(() => {
    if (wasOpen.current === open) return;
    wasOpen.current = open;
    onOpenChangeRef.current?.(open);
  }, [open]);

  // 级联浮层从触发按钮向右展开，宽度不超过视口边缘。
  useEffect(() => {
    if (!open || compact || align === "center") return;
    const rect = rootRef.current?.getBoundingClientRect();
    const panel = panelRef.current;
    if (!rect || !panel) return;
    const room = align === "end" ? rect.right - 16 : window.innerWidth - rect.left - 16;
    panel.style.maxWidth = `min(60rem, ${Math.max(240, Math.round(room))}px)`;
  }, [open, compact, align]);

  function clearTimer() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  function close(returnFocus = false) {
    clearTimer();
    setOpenedBy(null);
    if (returnFocus) triggerRef.current?.focus({ preventScroll: true });
  }

  function openWith(by: OpenedBy, focus: boolean) {
    clearTimer();
    focusOnOpen.current = focus;
    setOpenedBy(by);
  }

  // 键盘打开后焦点进入第一项；手机面板由 Modal 负责初始焦点。
  useEffect(() => {
    if (!open || compact || !focusOnOpen.current) return;
    focusOnOpen.current = false;
    focusFirstMenuItem(panelRef.current);
  }, [open, compact]);

  // 点外部关闭；浮层里打开的弹窗（重命名、确认）叠在上面时不关闭。
  useEffect(() => {
    if (!open || compact) return;
    function onPointerDown(event: PointerEvent) {
      if (hasOpenDialog() || rootRef.current?.contains(event.target as Node)) return;
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      setOpenedBy(null);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open, compact]);

  function onPointerEnter(event: React.PointerEvent) {
    if (compact || !isMouse(event)) return;
    clearTimer();
    if (open) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      setOpenedBy((current) => current ?? "hover");
    }, HOVER_OPEN_DELAY);
  }

  function onPointerLeave(event: React.PointerEvent) {
    if (compact || !isMouse(event)) return;
    clearTimer();
    if (openedBy !== "hover") return;
    timer.current = setTimeout(() => {
      timer.current = null;
      if (hasOpenDialog()) return;
      setOpenedBy((current) => (current === "hover" ? null : current));
    }, HOVER_CLOSE_DELAY);
  }

  return (
    <div
      ref={rootRef}
      className="hover-menu"
      data-open={open || undefined}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onBlur={(event) => {
        // Tab 离开整个浮层时关闭；点空白处由 pointerdown 处理。
        if (compact || !open) return;
        const next = event.relatedTarget as Node | null;
        if (!next || rootRef.current?.contains(next) || hasOpenDialog()) return;
        clearTimer();
        setOpenedBy(null);
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        title={title}
        aria-haspopup={compact ? "dialog" : buttonGroup ? undefined : "menu"}
        aria-expanded={open}
        aria-controls={open && !compact ? panelId : undefined}
        className={cn("top-nav-item", active && "is-active", triggerClassName)}
        onClick={(event) => {
          const keyboard = event.detail === 0;
          if (openedBy === "hover") {
            // 悬停已打开时点击改为固定打开，而不是关掉。
            setOpenedBy("click");
            if (keyboard) focusFirstMenuItem(panelRef.current);
            return;
          }
          if (open) close();
          else openWith(keyboard ? "keyboard" : "click", keyboard);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            if (open) focusFirstMenuItem(panelRef.current);
            else openWith("keyboard", true);
          } else if (event.key === "Escape" && open && !compact) {
            event.preventDefault();
            close(true);
          }
        }}
      >
        {active && (
          <m.span layoutId="top-nav-pill" className="top-nav-pill" transition={springSnappy} aria-hidden />
        )}
        <span>{label}</span>
        <ChevronDownIcon size={12} className="hover-menu-caret" />
      </button>

      {open && !compact && (
        <div className={cn("hover-menu-anchor", `is-${align}`)}>
          <m.div
            ref={panelRef}
            id={panelId}
            className={cn("hover-menu-panel", panelClassName)}
            style={{ transformOrigin: align === "end" ? "top right" : align === "center" ? "top center" : "top left" }}
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={springSnappy}
            onKeyDown={(event) => {
              if (moveMenuFocus(event)) return;
              if (event.key === "Escape" && !event.defaultPrevented) {
                event.preventDefault();
                event.stopPropagation();
                close(true);
              }
            }}
          >
            {children({ close, compact: false })}
          </m.div>
        </div>
      )}

      {open && compact && (
        <Modal
          labelledBy={titleId}
          onEscape={() => close(true)}
          className="hover-menu-layer fixed inset-0 z-[70] flex items-end"
        >
          <button
            type="button"
            aria-label="关闭"
            tabIndex={-1}
            onClick={() => close()}
            className="absolute inset-0 bg-ink/35 backdrop-blur-sm"
          />
          <section
            className="hover-menu-sheet sheet-in relative flex w-full flex-col bg-surface shadow-float"
            onKeyDown={(event) => {
              moveMenuFocus(event);
            }}
          >
            <header className="hover-menu-sheet-head">
              <h2 id={titleId}>{ariaLabel}</h2>
              <button
                type="button"
                className="icon-button"
                aria-label={`关闭${ariaLabel}`}
                onClick={() => close(true)}
              >
                <CloseIcon size={20} />
              </button>
            </header>
            <div className="hover-menu-sheet-body scroll-area">{children({ close, compact: true })}</div>
          </section>
        </Modal>
      )}
    </div>
  );
}
