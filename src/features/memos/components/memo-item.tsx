"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRightIcon, BookmarkIcon, CheckIcon, PenIcon, PinIcon, TrashIcon } from "@/components/icons";
import type { Memo } from "@/server/db/memos";
import { formatRelativeTime } from "@/lib/format";
import { siteDomain, safeHttpUrl } from "@/lib/validation";

export function MemoItem({
  memo,
  onStatus,
  onEdit,
  onDelete,
  onPin,
  activeTag,
  onTag,
  statusPending = false,
  pinPending = false,
}: {
  memo: Memo;
  onStatus: (id: string, status: "inbox" | "done") => void;
  onEdit: (memo: Memo) => void;
  onDelete: (memo: Memo) => void;
  onPin: (memo: Memo) => void;
  activeTag?: string;
  onTag: (tag: string) => void;
  statusPending?: boolean;
  pinPending?: boolean;
}) {
  const source = safeHttpUrl(memo.sourceUrl);
  const domain = siteDomain(source);
  const bodyRef = useRef<HTMLParagraphElement>(null);
  const [canCollapse, setCanCollapse] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const element = bodyRef.current;
    if (!element) return;
    function measure() {
      if (!element) return;
      const lineHeight = parseFloat(getComputedStyle(element).lineHeight);
      setCanCollapse(element.scrollHeight > lineHeight * 6 + 1);
    }
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(element);
    return () => observer?.disconnect();
  }, [memo.body]);

  return (
    <article className="memo-item">
      <div className="memo-item-meta">
        <time dateTime={memo.createdAt}>{formatRelativeTime(memo.createdAt)}</time>
        <span className="inline-flex items-center gap-1">
          {memo.status === "done" && <CheckIcon size={12} />}
          {{ note: "笔记", inbox: "待办", done: "已完成" }[memo.status]}
          {memo.status === "note" && (
            <button id={`memo-pin-${memo.id}`} type="button" className="icon-button memo-pin-button" aria-label={memo.pinnedAt ? "取消置顶笔记" : "置顶笔记"}
              title={memo.pinnedAt ? "取消置顶笔记" : "置顶笔记"} aria-pressed={Boolean(memo.pinnedAt)} aria-busy={pinPending}
              disabled={statusPending || pinPending} onClick={() => onPin(memo)}>
              <PinIcon size={14} />
            </button>
          )}
        </span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <p ref={bodyRef} className={`memo-body whitespace-pre-wrap ${expanded ? "" : "is-collapsed"}`}>
          {memo.body}
        </p>
        {canCollapse && (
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
              className="inline-flex min-h-8 max-w-full items-center gap-1.5 self-start text-[12px] text-muted underline decoration-border underline-offset-4 transition-colors hover:text-ink"
            >
              <span className="truncate">{domain}</span>
              <ArrowUpRightIcon size={12} className="shrink-0" />
            </a>
        )}
        {memo.tags.length > 0 && <div className="mt-auto flex flex-wrap gap-1.5">
          {memo.tags.map((tag) => (
            <button
              key={tag}
              type="button"
              aria-label={`筛选标签 ${tag}`}
              aria-pressed={activeTag === tag}
              onClick={() => onTag(tag)}
              title={tag}
              className={`chip min-h-8 max-w-full px-2.5 text-[11px] ${activeTag === tag ? "chip-active" : ""}`}
            >
              <span className="truncate">{tag}</span>
            </button>
          ))}
        </div>}
      </div>

      <div className="memo-item-actions">
        {memo.status !== "note" && <button
          type="button"
          className="btn btn-sm btn-secondary memo-status-button"
          disabled={statusPending || pinPending}
          onClick={() => onStatus(memo.id, memo.status === "inbox" ? "done" : "inbox")}
        >
          <CheckIcon size={13} />
          {memo.status === "done" ? "转回待处理" : "标记已完成"}
        </button>}
        <button type="button" className="icon-button ml-auto" aria-label="编辑" title="编辑" onClick={() => onEdit(memo)}>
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
        <button type="button" className="icon-button hover:text-accent" aria-label="删除" title="删除" onClick={() => onDelete(memo)}>
          <TrashIcon size={15} />
        </button>
      </div>
    </article>
  );
}
