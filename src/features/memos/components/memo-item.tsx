"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRightIcon, BookmarkIcon, CheckIcon, PenIcon, TrashIcon } from "@/components/icons";
import type { Memo } from "@/server/db/memos";
import type { MemoStatus } from "@/features/memos/schema";
import { formatRelativeTime } from "@/lib/format";
import { siteDomain, safeHttpUrl } from "@/lib/validation";

export function MemoItem({
  memo,
  onStatus,
  onEdit,
  onDelete,
  activeTag,
  onTag,
}: {
  memo: Memo;
  onStatus: (id: string, status: MemoStatus) => void;
  onEdit: (memo: Memo) => void;
  onDelete: (memo: Memo) => void;
  activeTag?: string;
  onTag: (tag: string) => void;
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
        {memo.status === "done" && (
          <span className="inline-flex items-center gap-1"><CheckIcon size={12} />已处理</span>
        )}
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
        {memo.tags.length > 0 && <div className="flex flex-wrap gap-1.5">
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
        <button
          type="button"
          className="btn btn-sm btn-secondary memo-status-button"
          onClick={() => onStatus(memo.id, memo.status === "done" ? "inbox" : "done")}
        >
          <CheckIcon size={13} />
          {memo.status === "done" ? "移回待处理" : "标记已处理"}
        </button>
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
