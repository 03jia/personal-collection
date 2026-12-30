"use client";

import { CloseIcon, CopyIcon, FolderIcon, PenIcon, TrashIcon } from "@/components/icons";
import { MarkdownContent } from "@/components/markdown-content";
import { Modal } from "@/components/modal";
import { RelativeTime } from "@/components/relative-time";
import type { Bookmark } from "@/server/db/bookmarks";
import { copyPrompt, PromptTags } from "./prompt-list";

export function PromptReaderDialog({ prompt, folderName, onClose, onEdit, onDelete, onTag }: {
  prompt: Bookmark;
  folderName?: string;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onTag: (name: string) => void;
}) {
  return (
    <Modal labelledBy="prompt-reader-title" className="modal-backdrop" onEscape={onClose}>
      <div className="modal-panel sheet-in prompt-dialog">
        <header role="presentation">
          <div className="min-w-0">
            <h2 className="modal-title line-clamp-2 wrap-anywhere" id="prompt-reader-title" title={prompt.title}>{prompt.title}</h2>
            <div className="prompt-meta mt-2">
              {folderName && <span className="flex min-w-0 items-center gap-1">
                <FolderIcon className="shrink-0" /><span className="truncate">{folderName}</span>
              </span>}
              <RelativeTime value={prompt.updatedAt} prefix="更新于 " />
            </div>
          </div>
          <button className="icon-button" type="button" aria-label="关闭" onClick={onClose}><CloseIcon size={18} /></button>
        </header>
        <div className="prompt-scroll" tabIndex={0} role="region" aria-label="提示词正文">
          {prompt.tags.length > 0 && <div className="prompt-meta mb-4"><PromptTags tags={prompt.tags} onTag={onTag} variant="detail" /></div>}
          <MarkdownContent content={prompt.note ?? ""} />
        </div>
        <footer role="presentation">
          <button type="button" className="btn btn-primary" onClick={() => copyPrompt(prompt)}><CopyIcon />复制原文</button>
          <button type="button" className="btn btn-secondary ml-auto" onClick={onEdit}><PenIcon />编辑</button>
          <button type="button" className="icon-button hover:text-accent" aria-label="删除" title="删除" onClick={onDelete}>
            <TrashIcon size={16} />
          </button>
        </footer>
      </div>
    </Modal>
  );
}
