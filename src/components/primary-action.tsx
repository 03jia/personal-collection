"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { ChevronDownIcon } from "@/components/icons";
import { springSnappy } from "@/lib/motion";

export type PrimaryActionItem = {
  label: string;
  icon: React.ReactNode;
  onSelect: () => void;
};

export type PrimaryActionConfig = {
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  /** 次操作，收进主按钮右侧的 ▾ 菜单；手机端不显示（见 design.md §5.0）。 */
  menu?: PrimaryActionItem[];
};

/** 每页唯一的主操作。 */
export function PrimaryAction({
  label,
  icon,
  onClick,
  menu = [],
  placement = "bottom",
}: PrimaryActionConfig & { placement?: "top" | "bottom" }) {
  const offset = placement === "top" ? 4 : -4;
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const menuId = useId();
  const hasMenu = menu.length > 0;

  useEffect(() => {
    if (!open) return;
    itemRefs.current[0]?.focus();
    function onPointerDown(event: Event) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  function closeAndReturnFocus() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  function onMenuKeyDown(event: React.KeyboardEvent) {
    const items = itemRefs.current.filter((item): item is HTMLButtonElement => item !== null);
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const delta = event.key === "ArrowDown" ? 1 : -1;
      items[(index + delta + items.length) % items.length]?.focus();
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      items[event.key === "Home" ? 0 : items.length - 1]?.focus();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeAndReturnFocus();
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  }

  return (
    <div ref={rootRef} className="primary-action" data-split={hasMenu || undefined}>
      <button type="button" onClick={onClick} aria-label={label} title={label} className="primary-action-main">
        {icon}
        <span className="primary-action-label">{label}</span>
      </button>
      {hasMenu && (
        <button
          ref={triggerRef}
          type="button"
          aria-label="更多操作"
          title="更多操作"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? menuId : undefined}
          onClick={() => setOpen((value) => !value)}
          onKeyDown={(event) => {
            if (event.key !== "ArrowDown") return;
            event.preventDefault();
            setOpen(true);
          }}
          className="primary-action-more"
        >
          <m.span className="flex" animate={{ rotate: open ? 180 : 0 }} transition={springSnappy}>
            <ChevronDownIcon size={13} />
          </m.span>
        </button>
      )}
      <AnimatePresence>
        {open && hasMenu && (
          <m.div
            id={menuId}
            role="menu"
            aria-label="更多操作"
            className={placement === "top" ? "primary-action-menu is-top" : "primary-action-menu"}
            style={{ transformOrigin: placement === "top" ? "bottom right" : "top right" }}
            initial={{ opacity: 0, scale: 0.96, y: offset }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: offset }}
            transition={springSnappy}
            onKeyDown={onMenuKeyDown}
          >
            {menu.map((item, index) => (
              <button
                key={item.label}
                ref={(node) => {
                  itemRefs.current[index] = node;
                }}
                type="button"
                role="menuitem"
                tabIndex={-1}
                className="primary-action-item"
                onClick={() => {
                  // 先把焦点还给触发按钮，弹窗关闭后才能归还到仍在页面上的元素。
                  closeAndReturnFocus();
                  item.onSelect();
                }}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}
