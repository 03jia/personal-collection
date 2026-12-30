"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CloseIcon, PlusIcon } from "@/components/icons";
import { Confirm } from "@/components/confirm";
import { Modal } from "@/components/modal";
import { TagInput } from "@/components/tag-input";
import { notifyFailure } from "@/lib/action-feedback";
import { actionFailure } from "@/lib/action-failure";
import { normalizeUrl } from "@/lib/validation";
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
  userId,
  kind,
  folders,
  tagSuggestions,
  editing,
  initial,
  defaultFolder,
  defaultTag,
  redirectOnSave,
  onClose,
  onSaved,
  onFolderChanged,
}: {
  userId: string;
  kind: CollectionKind;
  folders: Folder[];
  tagSuggestions: string[];
  editing: Bookmark | null;
  initial?: { url: string; title: string; reenter?: boolean };
  defaultFolder?: string | null;
  defaultTag?: string | null;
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
  const initialFolderId = (editing ? editing.folderId : defaultFolder) ?? "";
  const initialTags = editing?.tags ?? (defaultTag ? [defaultTag] : []);
  const [url, setUrl] = useState(initialUrl);
  const linkWarning = url.trim().length > 2000
    ? "链接超过 2000 个字符，请精简后再收藏。"
    : initial?.reenter && !url.trim() ? "登录时无法保留长链接，请重新粘贴完整网址。" : "";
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
  const previewId = useRef(0);
  const lastPreview = useRef<{ title: string; summary: string } | null>(null);
  const [createdFolders, setCreatedFolders] = useState<Folder[]>([]);
  const availableFolders = [...folders, ...createdFolders.filter(item => !folders.some(folder => folder.id === item.id))];
  useEffect(() => () => { previewId.current++; }, []);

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

  function changeUrl(value: string) {
    previewId.current++;
    setFetching(false);
    setUrl(value);
    setSiteName(null);
    setFaviconUrl(null);
    setCoverUrl(null);
    const previous = lastPreview.current;
    if (previous) {
      if (title === previous.title) setTitle("");
      if (summary === previous.summary) setSummary("");
      lastPreview.current = null;
    }
  }

  async function handleFetch(target: string, automatic = false) {
    if (!target.trim()) return toast.error("先粘贴一个链接");

    const request = ++previewId.current;
    setFetching(true);
    const result = await previewSite(userId, target).catch(actionFailure);
    if (request !== previewId.current) return;
    setFetching(false);
    if (!result.ok) {
      if (result.code === "UNAUTHENTICATED") return notifyFailure(result);
      return notifyFailure({ message: `${result.message}，可手动填写` });
    }

    const { preview } = result;
    if (!editing && preview.url.length <= 2000) setUrl(preview.url);
    // 请求返回前可能已经手动输入。自动读取只补空白，主动重读只替换未动过的字段。
    setTitle(current => (automatic ? !current.trim() : current === title) ? preview.title : current);
    setSummary(current => (automatic ? !current.trim() : current === summary) ? preview.summary ?? "" : current);
    lastPreview.current = { title: preview.title, summary: preview.summary ?? "" };
    setSiteName(preview.siteName);
    setFaviconUrl(preview.faviconUrl);
    setCoverUrl(preview.coverUrl ?? editing?.coverUrl ?? null);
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
      const result = await createFolderAction(userId, kind, name, newFolderParent || null).catch(actionFailure);
      if (!result.ok) return notifyFailure(result);
      setCreatedFolders(list => [...list, { id: result.id, name, parentId: newFolderParent || null, count: 0, position: availableFolders.length }]);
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
      userId,
      pasted ? { url: url.trim(), content: pasted } : url.trim(),
    ).catch(actionFailure);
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
    if (saving || generatingNote || creatingFolderRef.current) return;
    if (!url.trim()) return toast.error("请填写链接");
    const normalized = normalizeUrl(url);
    if (!normalized) return toast.error("请填写以 http:// 或 https:// 开头的有效链接");
    if (url.trim().length > 2000 || normalized.length > 2000) return toast.error("链接过长，请精简后再收藏");
    if (!title.trim()) return toast.error("请填写标题");

    previewId.current++;
    setFetching(false);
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
      ? updateBookmarkAction(userId, editing.id, {
          ...payload,
          original: {
            title: editing.title, summary: editing.summary, note: editing.note,
            folderId: editing.folderId, tags: editing.tags, siteName: editing.siteName,
            faviconUrl: editing.faviconUrl, coverUrl: editing.coverUrl,
          },
        })
      : createBookmarkAction(userId, payload)
    ).catch(actionFailure);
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
      <div className="modal-panel modal-panel--structured sheet-in max-w-[34rem]">
        <div className="modal-header flex items-start justify-between gap-4">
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
            className="icon-button -mr-1 -mt-1 shrink-0"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div>
            <label className={LABEL} htmlFor="url">
              链接
            </label>
          <div className="flex gap-2">
            <input
              id="url"
              aria-describedby={linkWarning ? "url-warning" : undefined}
              aria-invalid={linkWarning ? true : undefined}
              value={url}
              onChange={(event) => changeUrl(event.target.value)}
              onPaste={event => {
                const { selectionStart, selectionEnd, value } = event.currentTarget;
                if (selectionStart !== 0 || selectionEnd !== value.length) return;
                const pasted = event.clipboardData.getData("text/plain").trim();
                if (!/^https?:\/\//i.test(pasted) || pasted.length > 2000 || !normalizeUrl(pasted)) return;
                event.preventDefault();
                changeUrl(pasted);
                void handleFetch(pasted, true);
              }}
              inputMode="url"
              autoCapitalize="none"
              spellCheck={false}
              disabled={Boolean(editing) || saving || generatingNote}
              placeholder="https://example.com"
              className={cn(FIELD, editing && "text-muted")}
            />
            <button
              type="button"
              onClick={() => void handleFetch(url)}
              disabled={fetching || saving || generatingNote || Boolean(linkWarning)}
              className="btn btn-secondary shrink-0"
            >
              {fetching ? "读取中" : editing ? "重新读取" : "读取"}
            </button>
          </div>
          {linkWarning && <p role="alert" id="url-warning" className="mt-2 text-sm text-accent">{linkWarning}</p>}
        </div>

        <div className="mt-4">
          <label className={LABEL} htmlFor="title">
            标题
          </label>
          <input
            id="title"
            disabled={saving}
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
            disabled={saving}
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
            disabled={saving}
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
                disabled={generatingNote || saving}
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
                    disabled={generatingNote || saving}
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
                    disabled={saving || generatingNote || !pastedContent.trim()}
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
                folders={availableFolders}
                value={newFolderParent || null}
                  disabled={saving}
                onChange={(id) => setNewFolderParent(id ?? "")}
                ariaLabel="选择新建文件夹的上级"
                placeholder="新建在根目录"
                rootLabel="根目录"
                triggerClassName="h-[42px]"
              />
              <div className="flex gap-1.5">
                <input
                  autoFocus
                  disabled={saving}
                  value={folderDraft}
                  onChange={(event) => setFolderDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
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
                  disabled={saving}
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
                  folders={availableFolders}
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
                disabled={saving}
                className="icon-button h-[42px] w-[42px] border border-border"
              >
                <PlusIcon size={15} />
              </button>
            </div>
          )}
        </div>

        <div className="mt-4">
          <label className={LABEL} htmlFor="tags">
            标签 <span className="font-normal text-muted">· 最多 8 个</span>
          </label>
          <TagInput
            id="tags"
            tags={tags}
            onChange={setTags}
            suggestions={tagSuggestions}
            disabled={saving}
            commitOnBlur
            placeholder="输入后回车"
            onDraftChange={setTagDraft}
          />
          </div>
        </div>

        <div className="modal-footer">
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
            disabled={saving || generatingNote}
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
