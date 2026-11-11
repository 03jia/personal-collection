"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CloseIcon, PlusIcon } from "@/components/icons";
import { cn } from "@/lib/utils";
import type { CollectionKind } from "@/lib/kinds";
import type { Bookmark, Folder } from "@/server/db/bookmarks";
import {
  createBookmarkAction,
  createFolderAction,
  previewSiteAction,
  updateBookmarkAction,
} from "../actions";
import { folderRowsInTreeOrder } from "./folder-rail";

const FIELD =
  "w-full rounded-control border border-border bg-bg px-3 py-2 text-[13px] outline-none transition-colors placeholder:text-muted/55 focus:border-ink/30";
const LABEL = "mb-1.5 block text-[11.5px] font-medium text-muted";

export function BookmarkDialog({
  kind,
  folders,
  tagSuggestions,
  editing,
  onClose,
}: {
  kind: CollectionKind;
  folders: Folder[];
  tagSuggestions: string[];
  editing: Bookmark | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const [url, setUrl] = useState(editing?.url ?? "");
  const [title, setTitle] = useState(editing?.title ?? "");
  const [summary, setSummary] = useState(editing?.summary ?? "");
  const [note, setNote] = useState(editing?.note ?? "");
  const [folderId, setFolderId] = useState(editing?.folderId ?? "");
  const [tags, setTags] = useState<string[]>(editing?.tags ?? []);
  const [tagDraft, setTagDraft] = useState("");
  const [siteName, setSiteName] = useState<string | null>(editing?.siteName ?? null);
  const [faviconUrl, setFaviconUrl] = useState<string | null>(editing?.faviconUrl ?? null);
  const [coverUrl, setCoverUrl] = useState<string | null>(editing?.coverUrl ?? null);
  const [fetching, setFetching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [folderDraft, setFolderDraft] = useState("");
  const creatingFolderRef = useRef(false);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !saving) onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, saving]);

  function addTag(raw: string) {
    const value = raw.trim().slice(0, 20);
    if (!value || tags.includes(value) || tags.length >= 8) return;
    setTags([...tags, value]);
  }

  async function handleFetch() {
    const target = editing ? editing.url : url;
    if (!target.trim()) return toast.error("先粘贴一个链接");

    setFetching(true);
    const result = await previewSiteAction(target);
    setFetching(false);
    if (!result.ok) return toast.error(`${result.message}，可手动填写`);

    if (!editing) setUrl(result.preview.url);
    setTitle(result.preview.title);
    setSummary(result.preview.summary ?? "");
    setSiteName(result.preview.siteName);
    setFaviconUrl(result.preview.faviconUrl);
    setCoverUrl(result.preview.coverUrl);
    toast.success("已读取页面信息");
  }

  async function handleCreateFolder() {
    if (creatingFolderRef.current) return;
    const name = folderDraft.trim();
    if (!name) {
      setCreatingFolder(false);
      return;
    }
    creatingFolderRef.current = true;
    try {
      const result = await createFolderAction(kind, name, null);
      if (!result.ok) return toast.error(result.message);
      setFolderId(result.id);
      setFolderDraft("");
      setCreatingFolder(false);
      router.refresh();
    } finally {
      creatingFolderRef.current = false;
    }
  }

  async function handleSave() {
    if (!url.trim()) return toast.error("请填写链接");
    if (!title.trim()) return toast.error("请填写标题");

    setSaving(true);
    const payload = {
      url,
      title,
      summary: summary.trim() || null,
      note,
      folderId: folderId || null,
      tags,
      siteName,
      faviconUrl,
      coverUrl,
    };

    const result = editing
      ? await updateBookmarkAction(editing.id, payload)
      : await createBookmarkAction(payload);
    setSaving(false);

    if (!result.ok) return toast.error(result.message);
    toast.success(editing ? "已保存" : "已收藏");
    onClose();
    router.refresh();
  }

  const rows = folderRowsInTreeOrder(folders);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/25 px-0 backdrop-blur-[2px] sm:items-center sm:px-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <div className="max-h-[92vh] w-full max-w-[30rem] overflow-y-auto rounded-t-card border border-border bg-surface p-5 shadow-float sm:rounded-card">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-[16px] font-semibold tracking-[-0.015em]">
              {editing ? "编辑收藏" : "新增收藏"}
            </h2>
            <p className="mt-1 text-[12px] text-muted">
              {editing ? "修改标题、备注与归类。" : "粘贴链接后自动读取页面信息。"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="grid size-7 place-items-center rounded-[6px] text-muted transition-colors hover:bg-subtle hover:text-ink"
          >
            <CloseIcon size={13} />
          </button>
        </div>

        <div className="mt-5">
          <label className={LABEL} htmlFor="url">
            链接
          </label>
          <div className="flex gap-1.5">
            <input
              id="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              disabled={Boolean(editing)}
              placeholder="https://example.com"
              className={cn(FIELD, editing && "text-muted")}
            />
            <button
              type="button"
              onClick={handleFetch}
              disabled={fetching}
              className="shrink-0 rounded-control border border-border px-3 text-[12px] text-muted transition-colors hover:border-ink/30 hover:text-ink disabled:opacity-50"
            >
              {fetching ? "读取中" : "读取"}
            </button>
          </div>
        </div>

        <div className="mt-4">
          <label className={LABEL} htmlFor="title">
            标题
          </label>
          <input
            id="title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={200}
            className={FIELD}
          />
        </div>

        <div className="mt-4">
          <label className={LABEL} htmlFor="summary">
            摘要
          </label>
          <textarea
            id="summary"
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            rows={2}
            maxLength={500}
            className={cn(FIELD, "resize-none leading-relaxed")}
          />
        </div>

        <div className="mt-4">
          <label className={LABEL} htmlFor="note">
            备注
          </label>
          <textarea
            id="note"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={2}
            maxLength={2000}
            placeholder="为什么值得收藏？"
            className={cn(FIELD, "resize-none leading-relaxed")}
          />
        </div>

        <div className="mt-4">
          <label className={LABEL} htmlFor="folder">
            文件夹
          </label>
          {creatingFolder ? (
            <div className="flex gap-1.5">
              <input
                autoFocus
                value={folderDraft}
                onChange={(event) => setFolderDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") handleCreateFolder();
                  if (event.key === "Escape") setCreatingFolder(false);
                }}
                maxLength={24}
                placeholder="新文件夹名称"
                className={FIELD}
              />
              <button
                type="button"
                onClick={handleCreateFolder}
                className="shrink-0 rounded-control bg-ink px-3 text-[12px] text-bg"
              >
                创建
              </button>
            </div>
          ) : (
            <div className="flex gap-1.5">
              <select
                id="folder"
                value={folderId}
                onChange={(event) => setFolderId(event.target.value)}
                className={FIELD}
              >
                <option value="">未归档</option>
                {rows.map((row) => (
                  <option key={row.id} value={row.id}>
                    {"　".repeat(row.depth)}
                    {row.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setCreatingFolder(true)}
                aria-label="新建文件夹"
                className="grid w-9 shrink-0 place-items-center rounded-control border border-border text-muted transition-colors hover:text-ink"
              >
                <PlusIcon size={12} />
              </button>
            </div>
          )}
        </div>

        <div className="mt-4">
          <label className={LABEL} htmlFor="tags">
            标签 <span className="font-normal opacity-60">最多 8 个</span>
          </label>
          <div className="flex flex-wrap gap-1.5">
            {tags.map((tag) => (
              <span
                key={tag}
                className="inline-flex h-6 items-center gap-1 rounded-full border border-border bg-bg px-2 font-mono text-[11px]"
              >
                {tag}
                <button
                  type="button"
                  onClick={() => setTags(tags.filter((item) => item !== tag))}
                  aria-label={`移除标签 ${tag}`}
                  className="text-muted hover:text-ink"
                >
                  <CloseIcon size={9} />
                </button>
              </span>
            ))}
          </div>
          <input
            id="tags"
            value={tagDraft}
            onChange={(event) => setTagDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === ",") {
                event.preventDefault();
                addTag(tagDraft);
                setTagDraft("");
              }
            }}
            onBlur={() => {
              addTag(tagDraft);
              setTagDraft("");
            }}
            placeholder={tags.length >= 8 ? "已达上限" : "输入后回车"}
            disabled={tags.length >= 8}
            className={cn(FIELD, "mt-1.5")}
          />
          {tagSuggestions.length > 0 && tags.length < 8 && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {tagSuggestions
                .filter((tag) => !tags.includes(tag))
                .slice(0, 8)
                .map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => addTag(tag)}
                    className="rounded-full border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted transition-colors hover:border-ink/30 hover:text-ink"
                  >
                    + {tag}
                  </button>
                ))}
            </div>
          )}
        </div>

        <div className="mt-6 flex justify-end gap-2 border-t border-border pt-4">
          <button
            type="button"
            onClick={onClose}
            className="h-8 rounded-control border border-border px-3.5 text-[12.5px] text-muted transition-colors hover:text-ink"
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="h-8 rounded-control bg-ink px-4 text-[12.5px] font-medium text-bg transition-transform duration-150 hover:-translate-y-px active:translate-y-0 disabled:opacity-60"
          >
            {saving ? "保存中" : editing ? "保存" : "收藏"}
          </button>
        </div>
      </div>
    </div>
  );
}
