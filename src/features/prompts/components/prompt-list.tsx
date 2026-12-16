"use client";

import { toast } from "sonner";
import { CopyIcon, FolderIcon, PenIcon, TrashIcon } from "@/components/icons";
import { TagPill, type TagPillVariant } from "@/components/tag-pill";
import { notifyFailure } from "@/lib/action-feedback";
import { copyText } from "@/lib/clipboard";
import { formatRelativeTime } from "@/lib/format";
import type { Bookmark, Folder } from "@/server/db/bookmarks";

export async function copyPrompt(item: Bookmark) {
  if (await copyText(item.note ?? "")) toast("已复制提示词");
  else notifyFailure({ message: "复制失败，请手动打开复制" });
}

export function PromptTags({
  tags,
  onTag,
  variant = "meta",
  max,
}: {
  tags: string[];
  onTag: (name: string) => void;
  variant?: TagPillVariant;
  max?: number;
}) {
  const visible = max !== undefined ? tags.slice(0, max) : tags;
  const overflow = tags.length - visible.length;
  return (
    <>
      {visible.map((tag) => (
        <TagPill
          key={tag}
          variant={variant}
          label={tag}
          ariaLabel={`筛选标签 ${tag}`}
          onClick={() => onTag(tag)}
        />
      ))}
      {overflow > 0 && <span className="pc-tag-overflow">+{overflow}</span>}
    </>
  );
}

export function PromptList({ items, folders, selecting, selected, onToggle, onRead, onEdit, onDelete, onTag }: {
  items: Bookmark[];
  folders: Folder[];
  selecting: boolean;
  selected: Set<string>;
  onToggle: (id: string) => void;
  onRead: (id: string) => void;
  onEdit: (item: Bookmark) => void;
  onDelete: (item: Bookmark) => void;
  onTag: (tag: string) => void;
}) {
  const names = new Map(folders.map(folder => [folder.id, folder.name]));
  return (
    <ul className="prompt-grid" aria-label="提示词列表">
      {items.map(item => {
        const folder = item.folderId && names.get(item.folderId);
        return (
          <li key={item.id} className="prompt-card" data-selected={selected.has(item.id)}>
            <div className="prompt-card-top">
              {selecting && <label className="prompt-check">
                <input type="checkbox" aria-label={`选择 ${item.title}`} checked={selected.has(item.id)}
                  onChange={() => onToggle(item.id)} />
              </label>}
              <button type="button" className="prompt-open" aria-haspopup="dialog"
                aria-label={`查看 Prompt：${item.title}`} onClick={() => onRead(item.id)}>
                <span className="block truncate font-semibold">{item.title}</span>
                <span className="mt-1.5 line-clamp-3 text-sm leading-relaxed text-muted">{item.note}</span>
              </button>
            </div>
            <div className="prompt-meta">
              {folder && <span className="flex min-w-0 items-center gap-1">
                <FolderIcon className="shrink-0" /><span className="truncate">{folder}</span>
              </span>}
              <time dateTime={item.updatedAt}>{formatRelativeTime(item.updatedAt)}</time>
              <PromptTags tags={item.tags} onTag={onTag} variant="meta" max={3} />
            </div>
            <div className="prompt-actions">
              <button type="button" className="btn btn-secondary btn-sm" aria-label={`复制 ${item.title}`}
                onClick={() => copyPrompt(item)}><CopyIcon />复制</button>
              <button type="button" className="icon-button" aria-label={`编辑 ${item.title}`} title="编辑"
                onClick={() => onEdit(item)}><PenIcon size={16} /></button>
              <button type="button" className="icon-button hover:text-accent" aria-label={`删除 ${item.title}`} title="删除"
                onClick={() => onDelete(item)}><TrashIcon size={16} /></button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
