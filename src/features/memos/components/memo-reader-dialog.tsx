"use client";

import { toast } from "sonner";
import { ArrowUpRightIcon, CheckIcon, CircleCheckBigIcon, CloseIcon, CopyIcon, ListTodoIcon, NotebookPenIcon, PenIcon, PinIcon, TrashIcon } from "@/components/icons";
import { MarkdownContent } from "@/components/markdown-content";
import { Modal } from "@/components/modal";
import { TagPill } from "@/components/tag-pill";
import { notifyFailure } from "@/lib/action-feedback";
import { copyText } from "@/lib/clipboard";
import { RelativeTime } from "@/components/relative-time";
import { safeHttpUrl, siteDomain } from "@/lib/validation";
import type { Memo } from "@/server/db/memos";
import { MemoSyncBadge, type SyncState } from "./memo-item";

export function MemoReaderDialog({
  memo, syncState, pending, onClose, onToggle, onEdit, onDelete, onTag,
}: {
  memo: Memo;
  syncState?: SyncState;
  pending: boolean;
  onClose: () => void;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onTag: (name: string) => void;
}) {
  const note = memo.status === "note";
  const done = memo.status === "done";
  const Kind = note ? NotebookPenIcon : done ? CircleCheckBigIcon : ListTodoIcon;
  const Toggle = note ? PinIcon : done ? ListTodoIcon : CheckIcon;
  const toggleLabel = note ? (memo.pinnedAt ? "取消置顶" : "置顶") : (done ? "转回待处理" : "标记已完成");
  const source = safeHttpUrl(memo.sourceUrl);
  const disabled = Boolean(syncState) || pending;

  async function copy() {
    if (await copyText(memo.body)) toast("已复制原文");
    else notifyFailure({ message: "复制失败，请手动选择正文复制" });
  }

  return (
    <Modal labelledBy="memo-reader-title" className="modal-backdrop" onEscape={onClose}>
      <div className="modal-panel sheet-in memo-reader">
        <header role="presentation" className="memo-reader-header">
          <h2 id="memo-reader-title" className="memo-kind">
            <Kind size={16} />{note ? "笔记" : done ? "已完成待办" : "待办"}
          </h2>
          <RelativeTime value={memo.createdAt} />
          {syncState ? <MemoSyncBadge state={syncState} /> : memo.pinnedAt && <span className="inline-flex items-center gap-1"><PinIcon />已置顶</span>}
          <button type="button" className="icon-button ml-auto" aria-label="关闭" onClick={onClose}>
            <CloseIcon size={17} />
          </button>
        </header>
        <div className="memo-reader-body" tabIndex={0} role="region" aria-label="随记正文">
          {memo.title?.trim() && <h3 className="memo-reader-heading">{memo.title.trim()}</h3>}
          {memo.tags.length > 0 && (
            <div className="memo-item-tags mb-4">
              {memo.tags.map(tag => (
                <TagPill
                  key={tag}
                  variant="detail"
                  label={tag}
                  disabled={Boolean(syncState)}
                  ariaLabel={`筛选标签 ${tag}`}
                  onClick={() => onTag(tag)}
                />
              ))}
            </div>
          )}
          <MarkdownContent content={memo.body} />
          {source && (
            <a className="memo-source mt-5 inline-flex items-center gap-1 text-sm text-muted underline underline-offset-4"
              href={source} target="_blank" rel="noopener noreferrer">
              <span className="truncate">{siteDomain(source)}</span><ArrowUpRightIcon className="shrink-0" />
            </a>
          )}
        </div>
        <footer role="presentation" className="memo-reader-footer">
          <button type="button" className="btn btn-secondary" onClick={copy}><CopyIcon />复制原文</button>
          <button type="button" className="btn btn-secondary" disabled={disabled} aria-busy={pending} onClick={onToggle}>
            <Toggle />{toggleLabel}
          </button>
          <button type="button" className="icon-button ml-auto" aria-label="编辑" title="编辑" disabled={disabled} onClick={onEdit}>
            <PenIcon size={16} />
          </button>
          <button type="button" className="icon-button hover:text-accent" aria-label="删除" title="删除" disabled={disabled} onClick={onDelete}>
            <TrashIcon size={16} />
          </button>
        </footer>
      </div>
    </Modal>
  );
}
