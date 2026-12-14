"use client";

import Link from "next/link";
import * as m from "motion/react-m";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRightIcon, BookmarkIcon, CheckIcon, CloudCheckIcon, CloudOffIcon, CloudUploadIcon, HardDriveIcon, ListTodoIcon, NotebookPenIcon, PenIcon, PinIcon, TrashIcon } from "@/components/icons";
import type { Memo } from "@/server/db/memos";
import { formatRelativeTime } from "@/lib/format";
import { spring } from "@/lib/motion";
import { siteDomain, safeHttpUrl } from "@/lib/validation";

const CARD_HOVER = { y: -2 };

/** 经典回形针轮廓（外圈 → 中圈 → 内圈），只作装饰。 */
function PaperClip() {
  return (
    <svg viewBox="0 0 16 44" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5.5 12V31a2.5 2.5 0 0 0 5 0V7a4.5 4.5 0 0 0-9 0V35a6.5 6.5 0 0 0 13 0V14" />
    </svg>
  );
}

export function MemoItem({
  memo,
  density = "stream",
  onStatus,
  onEdit,
  onDelete,
  onPin,
  activeTag,
  onTag,
  statusPending = false,
  pinPending = false,
  syncState,
  syncError,
  onRetry,
}: {
  memo: Memo;
  density?: "stream" | "list";
  onStatus: (id: string, status: "inbox" | "done") => void;
  onEdit: (memo: Memo) => void;
  onDelete: (memo: Memo) => void;
  onPin: (memo: Memo) => void;
  activeTag?: string;
  onTag: (tag: string) => void;
  statusPending?: boolean;
  pinPending?: boolean;
  syncState?: "pending" | "syncing" | "failed";
  syncError?: string | null;
  onRetry?: () => void;
}) {
  const source = safeHttpUrl(memo.sourceUrl);
  const domain = siteDomain(source);
  const bodyRef = useRef<HTMLParagraphElement>(null);
  const [canCollapse, setCanCollapse] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const isNote = memo.status === "note";
  const compact = density === "list";
  const card = isNote && !compact;
  const variant = compact ? "memo-compact-row" : card ? "memo-note-card" : "memo-todo-row";
  const statusLabel = memo.status === "done" ? "转回待处理" : "标记已完成";
  const sync = {
    pending: { Icon: HardDriveIcon, text: "仅本机", label: "仅本机保存 · 等待同步" },
    syncing: { Icon: CloudUploadIcon, text: "同步中", label: "本机已保存 · 正在同步" },
    failed: { Icon: CloudOffIcon, text: "同步失败", label: "本机已保存 · 云端同步失败" },
    synced: { Icon: CloudCheckIcon, text: "已同步云端", label: "已同步云端" },
  }[syncState ?? "synced"];

  useEffect(() => {
    const element = bodyRef.current;
    if (compact || !element) return;
    function measure() {
      if (!element) return;
      const lineHeight = parseFloat(getComputedStyle(element).lineHeight);
      setCanCollapse(element.scrollHeight > lineHeight * 6 + 1);
    }
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(element);
    return () => observer?.disconnect();
  }, [memo.body, compact]);

  const pinButton = isNote && (
    <button id={`memo-pin-${memo.id}`} type="button" className="icon-button memo-pin-button" aria-label={memo.pinnedAt ? "取消置顶笔记" : "置顶笔记"}
      title={memo.pinnedAt ? "取消置顶笔记" : "置顶笔记"} aria-pressed={Boolean(memo.pinnedAt)} aria-busy={pinPending}
      disabled={Boolean(syncState) || statusPending || pinPending} onClick={() => onPin(memo)}>
      <PinIcon size={14} />
    </button>
  );

  return (
    // layoutId：置顶 / 取消置顶或同步完成在分区间移动时，卡片以弹簧滑到新位置；只动位置，不缩放正文。
    <m.article
      layout="position"
      layoutId={`memo-${density}-${memo.id}`}
      className={`memo-item ${variant}`}
      data-kind={memo.status === "note" ? "note" : "todo"}
      data-pinned={memo.status === "note" && memo.pinnedAt ? "true" : undefined}
      data-done={memo.status === "done" ? "true" : undefined}
      data-clip={card ? "true" : undefined}
      whileHover={card ? CARD_HOVER : undefined}
      transition={spring}
    >
      {card && <span className="memo-clip" aria-hidden="true"><PaperClip /></span>}
      <header className="memo-item-header">
        {!isNote && <span className="memo-kind sr-only"><ListTodoIcon size={14} />待办</span>}
        {memo.status === "done" && <span className="sr-only">已完成</span>}
        {isNote ? (
          <div className="memo-item-heading">
            <span className="memo-kind"><NotebookPenIcon size={compact ? 16 : 14} /><span className={compact ? "sr-only" : undefined}>笔记</span></span>
            {!compact && pinButton}
          </div>
        ) : (
          <button type="button" className="icon-button memo-status-button" aria-label={statusLabel} title={statusLabel}
            disabled={Boolean(syncState) || statusPending || pinPending}
            onClick={() => onStatus(memo.id, memo.status === "inbox" ? "done" : "inbox")}>
            <span aria-hidden="true">{memo.status === "done" && <CheckIcon size={14} />}</span>
          </button>
        )}
        <div className="memo-item-meta">
          <time dateTime={memo.createdAt}>{formatRelativeTime(memo.createdAt)}</time>
          <div className={compact && !syncState ? "sr-only" : "memo-sync-state"} role="status" aria-label={sync.label} title={sync.label} data-state={syncState ?? "synced"}>
            {(!compact || syncState) && <sync.Icon size={14} />}<span>{sync.text}</span>
          </div>
        </div>
      </header>
      <div className="memo-content">
        <p ref={bodyRef} title={compact ? memo.body : undefined}
          className={compact ? "memo-body truncate" : `memo-body whitespace-pre-wrap ${expanded ? "" : "is-collapsed"}`}>
          {/* 行内 span 承载删除线：完成时背景线从左到右逐行划过。 */}
          <span className="memo-body-text">{memo.body}</span>
        </p>
        {!compact && canCollapse && (
          <button
            type="button"
            className="self-start text-[12px] text-muted underline underline-offset-4 hover:text-ink"
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? "收起正文" : "展开全文"}
          </button>
        )}
        {source && (
            <a
              href={source}
              target="_blank"
              rel="noopener noreferrer"
              className="memo-source inline-flex min-w-0 items-center gap-1.5 text-[12px] text-muted underline decoration-border underline-offset-4 transition-colors hover:text-ink"
            >
              <span className="truncate">{domain}</span>
              <ArrowUpRightIcon size={12} className="shrink-0" />
            </a>
        )}
        {memo.tags.length > 0 && <div className="memo-item-tags">
          {memo.tags.slice(0, compact ? 2 : undefined).map((tag) => (
            <button
              key={tag}
              type="button"
              aria-label={`筛选标签 ${tag}`}
              aria-pressed={activeTag === tag}
              disabled={Boolean(syncState)}
              onClick={() => onTag(tag)}
              title={tag}
              className={`chip text-[11px] ${activeTag === tag ? "chip-active" : ""}`}
            >
              <span className="truncate">{tag}</span>
            </button>
          ))}
          {compact && memo.tags.length > 2 && <span className="hidden sm:inline">+{memo.tags.length - 2}</span>}
          {compact && memo.tags.length > 1 && <span className="sm:hidden">+{memo.tags.length - 1}</span>}
        </div>}
      </div>

      {syncState && <div className="memo-sync-feedback">
        {syncError && <p>{syncError}</p>}
        <button type="button" className="btn btn-secondary btn-sm" disabled={syncState === "syncing"}
          onClick={onRetry} aria-label={`重新同步：${memo.body.slice(0, 30)}`}>重新同步</button>
      </div>}

      <div className="memo-item-actions">
        {compact && pinButton}
        <button type="button" className="icon-button" aria-label="编辑" title={syncState ? "云端同步后可编辑" : "编辑"} disabled={Boolean(syncState)} onClick={() => onEdit(memo)}>
          <PenIcon size={15} />
        </button>
        {source && (
          <Link
            href={`/save?url=${encodeURIComponent(source)}&title=${encodeURIComponent(memo.body.slice(0, 60))}`}
            className="icon-button"
            aria-label="转成网站收藏"
            title="转成网站收藏"
          >
            <BookmarkIcon size={15} />
          </Link>
        )}
        <button type="button" className="icon-button hover:text-accent" aria-label="删除" title={syncState ? "云端同步后可删除" : "删除"} disabled={Boolean(syncState)} onClick={() => onDelete(memo)}>
          <TrashIcon size={15} />
        </button>
      </div>
    </m.article>
  );
}
