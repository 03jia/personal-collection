"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CloseIcon, PlusIcon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { cn } from "@/lib/utils";
import { parseModelMeta, type CollectionKind } from "@/lib/kinds";
import type { Bookmark, Folder } from "@/server/db/bookmarks";
import {
  createBookmarkAction,
  createFolderAction,
  previewSiteAction,
  updateBookmarkAction,
} from "../actions";
import { FolderPicker } from "./folder-picker";

const FIELD = "field";
const TEXTAREA = "field h-auto resize-none py-3 leading-relaxed";
const LABEL = "form-label";

export function BookmarkDialog({
  kind,
  folders,
  tagSuggestions,
  editing,
  initial,
  redirectOnSave,
  onClose,
}: {
  kind: CollectionKind;
  folders: Folder[];
  tagSuggestions: string[];
  editing: Bookmark | null;
  initial?: { url: string; title: string };
  redirectOnSave?: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [url, setUrl] = useState(editing?.url ?? initial?.url ?? "");
  const [title, setTitle] = useState(editing?.title ?? initial?.title ?? "");
  const [summary, setSummary] = useState(editing?.summary ?? "");
  const [note, setNote] = useState(editing?.note ?? "");
  const [folderId, setFolderId] = useState(editing?.folderId ?? "");
  const [tags, setTags] = useState<string[]>(editing?.tags ?? []);
  const [tagDraft, setTagDraft] = useState("");
  const [siteName, setSiteName] = useState<string | null>(editing?.siteName ?? null);
  const [faviconUrl, setFaviconUrl] = useState<string | null>(editing?.faviconUrl ?? null);
  const [coverUrl, setCoverUrl] = useState<string | null>(editing?.coverUrl ?? null);
  const modelMeta = parseModelMeta(editing?.meta ?? {});
  const [provider, setProvider] = useState(modelMeta?.provider ?? "");
  const [contextWindow, setContextWindow] = useState(
    modelMeta?.contextWindow ? String(modelMeta.contextWindow) : "",
  );
  const [pricing, setPricing] = useState(modelMeta?.pricing ?? "");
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

    const parsedContext = contextWindow.trim() ? Number(contextWindow.trim()) : null;
    if (kind === "model" && parsedContext !== null && (!Number.isInteger(parsedContext) || parsedContext <= 0)) {
      return toast.error("上下文长度需为正整数");
    }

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
      provider: kind === "model" ? provider.trim() || null : null,
      contextWindow: kind === "model" ? parsedContext : null,
      pricing: kind === "model" ? pricing.trim() || null : null,
    };

    const result = editing
      ? await updateBookmarkAction(kind, editing.id, payload)
      : await createBookmarkAction(kind, payload);
    setSaving(false);

    if (!result.ok) return toast.error(result.message);
    toast.success(editing ? "已保存" : "已收藏");
    if (redirectOnSave) {
      router.push(redirectOnSave);
      return;
    }
    onClose();
    router.refresh();
  }

  return (
    <Modal
      labelledBy="bookmark-dialog-title"
      className="modal-backdrop"
    >
      <div
        className="flex h-full w-full items-end justify-center sm:items-center"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget && !saving) onClose();
        }}
      >
      <div className="modal-panel sheet-in max-w-[34rem]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="bookmark-dialog-title" className="modal-title">
              {kind === "model"
                ? editing
                  ? "编辑 AI 模型"
                  : "新增 AI 模型"
                : editing
                  ? "编辑收藏"
                  : "新增收藏"}
            </h2>
            <p className="modal-hint">
              {kind === "model"
                ? "保存模型名称、提供方、上下文长度、价格与文档链接。"
                : editing
                  ? "修改标题、备注与归类；需要更新页面信息时点「重新读取」。"
                  : "粘贴链接后自动读取页面信息。"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="icon-button -mr-1 -mt-1"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <div className="mt-6">
          <label className={LABEL} htmlFor="url">
            {kind === "model" ? "文档链接" : "链接"}
          </label>
          <div className="flex gap-2">
            <input
              id="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              disabled={Boolean(editing)}
              placeholder={kind === "model" ? "https://docs.example.com/model" : "https://example.com"}
              className={cn(FIELD, editing && "text-muted")}
            />
            <button
              type="button"
              onClick={handleFetch}
              disabled={fetching}
              className="btn btn-secondary shrink-0"
            >
              {fetching ? "读取中" : editing ? "重新读取" : "读取"}
            </button>
          </div>
        </div>

        <div className="mt-4">
          <label className={LABEL} htmlFor="title">
            {kind === "model" ? "模型名称" : "标题"}
          </label>
          <input
            id="title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={200}
            className={FIELD}
          />
        </div>

        {kind === "model" && (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={LABEL} htmlFor="provider">
                提供方
              </label>
              <input
                id="provider"
                value={provider}
                onChange={(event) => setProvider(event.target.value)}
                maxLength={80}
                placeholder="OpenAI"
                className={FIELD}
              />
            </div>
            <div>
              <label className={LABEL} htmlFor="context-window">
                上下文长度
              </label>
              <input
                id="context-window"
                value={contextWindow}
                onChange={(event) => setContextWindow(event.target.value)}
                inputMode="numeric"
                placeholder="128000"
                className={FIELD}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={LABEL} htmlFor="pricing">
                价格
              </label>
              <input
                id="pricing"
                value={pricing}
                onChange={(event) => setPricing(event.target.value)}
                maxLength={120}
                placeholder="$3 / 百万输入 tokens"
                className={FIELD}
              />
            </div>
          </div>
        )}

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
            className={TEXTAREA}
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
            className={TEXTAREA}
          />
        </div>

        <div className="mt-4">
          <span className={LABEL}>文件夹</span>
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
                className="btn btn-primary shrink-0"
              >
                创建
              </button>
            </div>
          ) : (
            <div className="flex gap-1.5">
              <div className="min-w-0 flex-1">
                <FolderPicker
                  folders={folders}
                  value={folderId || null}
                  onChange={(id) => setFolderId(id ?? "")}
                  disabled={saving}
                />
              </div>
              <button
                type="button"
                onClick={() => setCreatingFolder(true)}
                aria-label="新建文件夹"
                className="icon-button h-[42px] w-[42px] border border-border"
              >
                <PlusIcon size={15} />
              </button>
            </div>
          )}
        </div>

        <div className="mt-4">
          <label className={LABEL} htmlFor="tags">
            标签 <span className="font-normal opacity-60">· 最多 8 个</span>
          </label>
          <div className="flex flex-wrap gap-2">
            {tags.map((tag) => (
              <span
                key={tag}
                className="inline-flex h-7 items-center gap-1.5 rounded-full border border-border bg-bg px-2.5 font-mono text-[12px]"
              >
                {tag}
                <button
                  type="button"
                  onClick={() => setTags(tags.filter((item) => item !== tag))}
                  aria-label={`移除标签 ${tag}`}
                  className="text-muted transition-colors hover:text-ink"
                >
                  <CloseIcon size={11} />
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
            className={cn(FIELD, "mt-2")}
          />
          {tagSuggestions.length > 0 && tags.length < 8 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {tagSuggestions
                .filter((tag) => !tags.includes(tag))
                .slice(0, 8)
                .map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => addTag(tag)}
                    className="chip h-7 px-2.5 font-mono text-[11px]"
                  >
                    + {tag}
                  </button>
                ))}
            </div>
          )}
        </div>

        <div className="modal-actions mt-7 flex justify-end gap-2 border-t border-border pt-5">
          <button
            type="button"
            onClick={onClose}
            className="btn btn-secondary"
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="btn btn-primary"
          >
            {saving ? "保存中" : editing ? "保存" : "收藏"}
          </button>
        </div>
      </div>
      </div>
    </Modal>
  );
}
