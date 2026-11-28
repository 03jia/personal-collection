"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRightIcon, CheckIcon, PenIcon, TrashIcon } from "@/components/icons";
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
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[12px] text-muted">
          {source && (
            <a
              href={source}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-8 items-center gap-1.5 font-mono underline decoration-border underline-offset-4 transition-colors hover:text-ink"
            >
              {domain}
              <ArrowUpRightIcon size={12} />
            </a>
          )}
          <time dateTime={memo.createdAt}>{formatRelativeTime(memo.createdAt)}</time>
          {memo.tags.map((tag) => (
            <button
              key={tag}
              type="button"
              aria-label={`筛选标签 ${tag}`}
              aria-pressed={activeTag === tag}
              onClick={() => onTag(tag)}
              className={`chip min-h-8 px-2.5 font-mono text-[11px] ${activeTag === tag ? "chip-active" : ""}`}
            >
              {tag}
            </button>
          ))}
        </div>
      </div>

      <div className="memo-item-actions">
        <button
          type="button"
          className="btn btn-sm btn-secondary"
          onClick={() => onStatus(memo.id, memo.status === "done" ? "inbox" : "done")}
        >
          <CheckIcon size={13} />
          {memo.status === "done" ? "移回待处理" : "标记已处理"}
        </button>
        <button type="button" className="btn btn-sm btn-secondary" onClick={() => onEdit(memo)}>
          <PenIcon size={13} />
          编辑
        </button>
        {source && (
          <Link
            href={`/save?url=${encodeURIComponent(source)}&title=${encodeURIComponent(memo.body.slice(0, 60))}`}
            className="btn btn-sm btn-secondary"
          >
            转成网站收藏
          </Link>
        )}
        <button type="button" className="btn btn-sm btn-danger" onClick={() => onDelete(memo)}>
          <TrashIcon size={13} />
          删除
        </button>
      </div>
    </article>
  );
}
