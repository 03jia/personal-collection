"use client";

import { useCallback, useEffect, useRef, useState, type Ref } from "react";
import * as m from "motion/react-m";
import { SearchIcon } from "@/components/icons";
import { hasOpenDialog } from "@/components/dialog-layer";
import { useHotkey } from "@/components/use-hotkey";
import { useMediaQuery } from "@/components/use-media-query";
import { springSnappy } from "@/lib/motion";
import { cn } from "@/lib/utils";

type Props = {
  value: string;
  onChange: (value: string) => void;
  onSearch: () => void;
  placeholder: string;
  ariaLabel: string;
  /** 已提交的关键词；与输入一致时才显示结果数。 */
  appliedValue?: string;
  total?: number;
  /** 输入即筛选（由页面自行防抖），不提示“回车搜索”。 */
  live?: boolean;
  ref?: Ref<HTMLInputElement>;
};

/**
 * 全站唯一的搜索框，位于顶栏（docs/design.md §5.0）。
 * 提交式：回车或点放大镜才搜索；`/` 聚焦并全选；手机端收为图标，点开后展开。
 */
export function TopbarSearch({
  value,
  onChange,
  onSearch,
  placeholder,
  ariaLabel,
  appliedValue,
  total,
  live = false,
  ref,
}: Props) {
  const compact = useMediaQuery("(max-width: 767px)");
  const [expanded, setExpanded] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const collapsed = compact && !expanded;

  const setInput = useCallback(
    (node: HTMLInputElement | null) => {
      inputRef.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref) (ref as { current: HTMLInputElement | null }).current = node;
    },
    [ref],
  );

  useEffect(() => {
    if (!compact) setExpanded(false);
  }, [compact]);

  useEffect(() => {
    if (compact && expanded) inputRef.current?.focus();
  }, [compact, expanded]);

  useHotkey("/", () => {
    if (collapsed) {
      setExpanded(true);
      return;
    }
    inputRef.current?.focus();
    inputRef.current?.select();
  });

  // ⌘K / Ctrl+K 与 `/` 等效；有弹窗或输入法组字时不抢焦点。
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      if (event.key.toLowerCase() !== "k" || event.isComposing || hasOpenDialog()) return;
      event.preventDefault();
      if (collapsed) {
        setExpanded(true);
        return;
      }
      inputRef.current?.focus();
      inputRef.current?.select();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [collapsed]);

  const draft = value.trim();
  const applied = (appliedValue ?? "").trim();
  let hint: React.ReactNode = null;
  if (!draft) hint = <kbd className="topbar-kbd">/</kbd>;
  else if (!live && draft !== applied) hint = "回车搜索";
  else if (draft === applied && total !== undefined) hint = `${total} 条结果`;

  return (
    <m.form
      layout
      transition={springSnappy}
      role="search"
      className={cn("topbar-search", collapsed && "is-collapsed", compact && expanded && "is-expanded")}
      onSubmit={(event) => {
        event.preventDefault();
        if (collapsed) setExpanded(true);
        else onSearch();
      }}
    >
      <button
        type={collapsed ? "button" : "submit"}
        aria-label={collapsed ? "打开搜索" : "搜索"}
        aria-expanded={compact ? expanded : undefined}
        onClick={collapsed ? () => setExpanded(true) : undefined}
        className="topbar-search-icon"
      >
        <SearchIcon size={collapsed ? 18 : 15} />
      </button>
      {!collapsed && (
        <input
          ref={setInput}
          type="search"
          enterKeyHint="search"
          value={value}
          maxLength={120}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            onChange("");
            event.currentTarget.blur();
            if (compact) setExpanded(false);
          }}
          placeholder={placeholder}
          aria-label={ariaLabel}
        />
      )}
      {!collapsed && hint && <span className="topbar-search-hint">{hint}</span>}
      {compact && expanded && (
        <button type="button" className="topbar-search-cancel" onClick={() => setExpanded(false)}>
          取消
        </button>
      )}
    </m.form>
  );
}
