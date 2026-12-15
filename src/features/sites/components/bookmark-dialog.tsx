"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CloseIcon, PlusIcon } from "@/components/icons";
import { Confirm } from "@/components/confirm";
import { Modal } from "@/components/modal";
import { notifyFailure } from "@/lib/action-feedback";
import { cn } from "@/lib/utils";
import type { CollectionKind } from "@/lib/kinds";
import type { Bookmark, Folder } from "@/server/db/bookmarks";
import { generateSiteIntroAction } from "@/features/settings/actions";
import { NoteField } from "@/features/settings/components/note-field";
import {
  createBookmarkAction,
  createFolderAction,
  updateBookmarkAction,
} from "../actions";
import { previewSite } from "../reads";
import { clearCollectionCache } from "@/features/collection/components/collection-cache";
import { FolderPicker } from "@/features/collection/components/folder-picker";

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
  onSaved,
  onFolderChanged,
}: {
  kind: CollectionKind;
  folders: Folder[];
  tagSuggestions: string[];
  editing: Bookmark | null;
  initial?: { url: string; title: string };
  redirectOnSave?: string;
  onClose: () => void;
  onSaved?: (bookmark: Bookmark) => void;
  onFolderChanged?: () => void;
}) {
  const router = useRouter();
  const initialUrl = editing?.url ?? initial?.url ?? "";
  const initialTitle = editing?.title ?? initial?.title ?? "";
  const initialSummary = editing?.summary ?? "";
  const initialNote = editing?.note ?? "";
  const initialFolderId = editing?.folderId ?? "";
  const initialTags = editing?.tags ?? [];
  const [url, setUrl] = useState(initialUrl);
  const [title, setTitle] = useState(initialTitle);
  const [summary, setSummary] = useState(initialSummary);
  const [note, setNote] = useState(initialNote);
  const [folderId, setFolderId] = useState(initialFolderId);
  const [tags, setTags] = useState<string[]>(initialTags);
  const [tagDraft, setTagDraft] = useState("");
  const [siteName, setSiteName] = useState<string | null>(editing?.siteName ?? null);
  const [faviconUrl, setFaviconUrl] = useState<string | null>(editing?.faviconUrl ?? null);
  const [coverUrl, setCoverUrl] = useState<string | null>(editing?.coverUrl ?? null);
  const [fetching, setFetching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [generatingNote, setGeneratingNote] = useState(false);
  const [aiConfirmOpen, setAiConfirmOpen] = useState(false);
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pastedContent, setPastedContent] = useState("");
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [folderDraft, setFolderDraft] = useState("");
  const [newFolderParent, setNewFolderParent] = useState("");
  const creatingFolderRef = useRef(false);

  const isDirty =
    url !== initialUrl ||
    title !== initialTitle ||
    summary !== initialSummary ||
    note !== initialNote ||
    folderId !== initialFolderId ||
    tagDraft.trim() !== "" ||
    tags.length !== initialTags.length ||
    tags.some((item, index) => item !== initialTags[index]);

  function requestClose() {
    if (saving) return;
    if (isDirty) {
      setDiscardConfirmOpen(true);
      return;
    }
    onClose();
  }

  function addTag(raw: string) {
    const value = raw.trim().slice(0, 20);
    if (!value || tags.includes(value) || tags.length >= 8) return;
    setTags([...tags, value]);
  }

  async function handleFetch() {
    const target = editing ? editing.url : url;
    if (!target.trim()) return toast.error("先粘贴一个链接");

    setFetching(true);
    const result = await previewSite(target);
    setFetching(false);
    if (!result.ok) {
      if (result.code === "UNAUTHENTICATED") return notifyFailure(result);
      return toast.error(`${result.message}，可手动填写`);
    }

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
      const result = await createFolderAction(kind, name, newFolderParent || null);
      if (!result.ok) return notifyFailure(result);
      setFolderId(result.id);
      setFolderDraft("");
      setCreatingFolder(false);
      clearCollectionCache();
      onFolderChanged?.();
    } finally {
      creatingFolderRef.current = false;
    }
  }

  async function runAiNote(pasted?: string) {
    if (!url.trim()) return toast.error("请先填写链接");
    setGeneratingNote(true);
    const result = await generateSiteIntroAction(
      pasted ? { url: url.trim(), content: pasted } : url.trim(),
    );
    setGeneratingNote(false);
    if (!result.ok) {
      // 抓不到正文或正文不足时给出可操作的补救路径：粘贴正文再生成。
      if (/无法读取页面内容|内容不足|信息不足/.test(result.message)) setPasteOpen(true);
      return notifyFailure(result);
    }
    setNote(result.value ?? "");
    setPasteOpen(false);
    setPastedContent("");
    toast.success("备注已生成，可继续修改");
  }

  function handleAiNote() {
    if (!url.trim()) return toast.error("请先填写链接");
    if (note.trim()) {
      setAiConfirmOpen(true);
      return;
    }
    void runAiNote();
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

    const result = await (editing
      ? updateBookmarkAction(editing.id, payload)
      : createBookmarkAction(payload)
    ).catch(() => ({ ok: false as const, message: "保存失败，请重试" }));
    setSaving(false);

    if (!result.ok) return notifyFailure(result);
    toast.success(editing ? "已保存" : "已收藏");
    if (!onSaved || redirectOnSave) clearCollectionCache();
    onSaved?.(result.bookmark);
    if (redirectOnSave) {
      router.push(redirectOnSave);
      return;
    }
    onClose();
  }

  return (
    <Modal
      labelledBy="bookmark-dialog-title"
      className="modal-backdrop"
      dismissOnBackdrop={!saving}
      onEscape={saving ? undefined : requestClose}
      onBackdropClick={saving ? undefined : requestClose}
    >
      <div className="modal-panel sheet-in max-w-[34rem]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="bookmark-dialog-title" className="modal-title">
              {editing ? "编辑收藏" : "新增收藏"}
            </h2>
            <p className="modal-hint">
              {editing
                ? "修改标题、备注与归类；需要更新页面信息时点「重新读取」。"
                : "粘贴链接后自动读取页面信息。"}
            </p>
          </div>
          <button
            type="button"
            onClick={requestClose}
            disabled={saving}
            aria-label="关闭"
            className="icon-button -mr-1 -mt-1"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <div className="mt-6">
          <label className={LABEL} htmlFor="url">
            链接
          </label>
          <div className="flex gap-2">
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
              className="btn btn-secondary shrink-0"
            >
              {fetching ? "读取中" : editing ? "重新读取" : "读取"}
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
            className={TEXTAREA}
          />
        </div>

        <div className="mt-4">
          <NoteField
            value={note}
            onChange={setNote}
            onGenerate={handleAiNote}
            generating={generatingNote}
            placeholder="为什么值得收藏？"
            hint="点击右下角图标，让 AI 提炼功能；结果只填入本框，不会自动保存。"
          />
          {pasteOpen && (
            <div className="mt-2 rounded-[12px] border border-border bg-bg/45 px-3.5 py-3">
              <label className={LABEL} htmlFor="ai-pasted-content">
                页面抓不到？粘贴正文再生成
              </label>
              <textarea
                id="ai-pasted-content"
                value={pastedContent}
                onChange={(event) => setPastedContent(event.target.value)}
                rows={4}
                maxLength={20000}
                placeholder="把页面上的正文复制粘贴到这里（至少 80 字）"
                className={cn(TEXTAREA, "min-h-[6rem] text-[13px]")}
              />
              <div className="mt-2 flex items-center justify-between gap-2">
                <p className="text-[11px] text-muted">
                  只把这段文字发给 AI，不再抓取页面，也不消耗抓取配额。
                </p>
                <div className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPasteOpen(false);
                      setPastedContent("");
                    }}
                    className="btn btn-ghost btn-sm"
                  >
                    收起
                  </button>
                  <button
                    type="button"
                    onClick={() => void runAiNote(pastedContent)}
                    disabled={generatingNote || !pastedContent.trim()}
                    className="btn btn-secondary btn-sm disabled:opacity-45"
                  >
                    {generatingNote ? "生成中…" : "用这段正文生成"}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="mt-4">
          <span className={LABEL}>文件夹</span>
          {creatingFolder ? (
            <div className="space-y-2">
              <FolderPicker
                folders={folders}
                value={newFolderParent || null}
                onChange={(id) => setNewFolderParent(id ?? "")}
                ariaLabel="选择新建文件夹的上级"
                placeholder="新建在根目录"
                rootLabel="根目录"
                triggerClassName="h-[42px]"
              />
              <div className="flex gap-1.5">
                <input
                  autoFocus
                  value={folderDraft}
                  onChange={(event) => setFolderDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") handleCreateFolder();
                    if (event.key === "Escape") {
                      event.preventDefault();
                      setCreatingFolder(false);
                    }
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
                onClick={() => {
                  setNewFolderParent(folderId);
                  setCreatingFolder(true);
                }}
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
              // 中文输入法用回车确认候选词时也会触发 keydown，此时不该添加标签
              if (event.nativeEvent.isComposing) return;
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
            onClick={requestClose}
            disabled={saving}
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

      {aiConfirmOpen && (
        <Confirm
          title="覆盖当前备注"
          message="AI 生成会替换备注中已有的内容。"
          confirmLabel="覆盖"
          danger={false}
          onCancel={() => setAiConfirmOpen(false)}
          onConfirm={() => {
            setAiConfirmOpen(false);
            void runAiNote();
          }}
        />
      )}

      {discardConfirmOpen && (
        <Confirm
          title="放弃未保存的修改？"
          message="关闭后，当前尚未保存的更改将会丢失。"
          cancelLabel="继续编辑"
          confirmLabel="放弃"
          danger
          onCancel={() => setDiscardConfirmOpen(false)}
          onConfirm={() => {
            setDiscardConfirmOpen(false);
            onClose();
          }}
        />
      )}
    </Modal>
  );
}
