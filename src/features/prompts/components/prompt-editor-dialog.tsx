"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Confirm } from "@/components/confirm";
import { CloseIcon, SparklesIcon } from "@/components/icons";
import { MarkdownEditor } from "@/components/markdown-editor";
import { Modal } from "@/components/modal";
import { createFolderAction } from "@/features/sites/actions";
import { FolderDialog } from "@/features/collection/components/folder-dialog";
import { FolderPicker } from "@/features/collection/components/folder-picker";
import { generateTitleAction } from "@/features/settings/actions";
import { titleContentError } from "@/lib/title-content";
import { notifyFailure } from "@/lib/action-feedback";
import type { Bookmark, Folder } from "@/server/db/bookmarks";
import { createPromptAction, updatePromptAction } from "../actions";

export function PromptEditorDialog({ prompt, folders, defaultFolder, defaultTag, suggestions, onFoldersChanged, onClose, onSaved }: {
  prompt: Bookmark | null;
  folders: Folder[];
  defaultFolder: string | null;
  defaultTag: string | null;
  suggestions: string[];
  onFoldersChanged: () => void;
  onClose: () => void;
  onSaved: (item: Bookmark) => void;
}) {
  const initialTitle = prompt?.title ?? "";
  const initialBody = prompt?.note ?? "";
  const initialFolderId = prompt ? prompt.folderId : defaultFolder;
  const initialTags = prompt?.tags ?? (defaultTag ? [defaultTag] : []);
  const [title, setTitle] = useState(initialTitle);
  const [body, setBody] = useState(initialBody);
  const [folderId, setFolderId] = useState(initialFolderId);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [parentId, setParentId] = useState<string | null>(null);
  const [created, setCreated] = useState<Folder[]>([]);
  const options = [...folders, ...created.filter(item => !folders.some(folder => folder.id === item.id))];
  const [tags, setTags] = useState(initialTags);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmTitle, setConfirmTitle] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [generating, setGenerating] = useState(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const isDirty =
    title !== initialTitle ||
    body !== initialBody ||
    folderId !== initialFolderId ||
    draft.trim() !== "" ||
    tags.length !== initialTags.length ||
    tags.some((item, index) => item !== initialTags[index]);

  function requestClose() {
    if (saving) return;
    if (isDirty) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  }

  const choices = suggestions.filter(name => !tags.includes(name) && name.includes(draft.trim())).slice(0, 8);

  async function extractTitle() {
    if (generating || saving) return;
    setGenerating(true);
    setError("");
    try {
      const result = await generateTitleAction({ kind: "prompt", content: body });
      if (!mounted.current) return;
      if (!result.ok) return notifyFailure(result);
      if (!result.value) return notifyFailure({ message: "未提取到标题，请手动填写" });
      setTitle(result.value);
      toast.success("已提取标题");
    } catch {
      if (mounted.current) notifyFailure({ message: "标题提取失败，请稍后重试" });
    } finally {
      if (mounted.current) setGenerating(false);
    }
  }

  function requestTitle() {
    const message = titleContentError(body);
    if (message) return notifyFailure({ message });
    if (title.trim()) setConfirmTitle(true);
    else void extractTitle();
  }

  async function createFolder(name: string) {
    try {
      const result = await createFolderAction("prompt", name, parentId);
      if (!result.ok) return result;
      setCreated(items => [...items, { id: result.id, name, parentId, position: options.length, count: 0 }]);
      setFolderId(result.id);
      setCreatingFolder(false);
      toast.success("文件夹已创建并选中");
      onFoldersChanged();
      return result;
    } catch {
      return { ok: false as const, message: "文件夹创建失败，请重试" };
    }
  }

  function addTag(name: string) {
    const tag = name.trim();
    if (!tag || tag.length > 20 || tags.length >= 8) return;
    if (!tags.includes(tag)) setTags([...tags, tag]);
    setDraft("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving || generating) return;
    if (!title.trim() || !body.trim()) {
      setError("请填写标题和提示词正文");
      return;
    }
    setSaving(true);
    setError("");
    const pending = draft.trim();
    const input = { title, body, folderId, tags: pending && !tags.includes(pending) ? [...tags, pending] : tags };
    try {
      const result = prompt ? await updatePromptAction(prompt.id, input) : await createPromptAction(input);
      if (!result.ok) {
        notifyFailure(result);
        return;
      }
      toast(prompt ? "已保存修改" : "已创建 Prompt");
      onSaved(result.bookmark);
      onClose();
    } catch {
      notifyFailure({ message: "保存失败，请重试" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      labelledBy="prompt-editor-title"
      className="modal-backdrop"
      dismissOnBackdrop={!saving}
      onEscape={saving ? undefined : requestClose}
      onBackdropClick={saving ? undefined : requestClose}
    >
      <form className="modal-panel sheet-in prompt-dialog prompt-editor" noValidate onSubmit={submit} aria-busy={saving}>
        <header>
          <h2 className="modal-title" id="prompt-editor-title">{prompt ? "编辑 Prompt" : "新建 Prompt"}</h2>
          <button type="button" className="icon-button" aria-label="关闭" disabled={saving} onClick={requestClose}><CloseIcon size={18} /></button>
        </header>
        <div className="prompt-scroll">
          <fieldset className="min-w-0 space-y-4" disabled={saving}>
          <div>
            <label className="form-label" htmlFor="prompt-title">标题</label>
            <div className="flex items-center gap-2" aria-busy={generating}>
              <input className="field min-w-0 flex-1" id="prompt-title" required data-autofocus maxLength={120}
                disabled={generating} value={title} onChange={event => setTitle(event.target.value)} />
              <button type="button" className="btn btn-secondary btn-sm min-h-11 shrink-0"
                title="根据提示词正文提取标题" disabled={generating} onClick={requestTitle}>
                <SparklesIcon size={15} className={generating ? "animate-pulse" : undefined} />
                {generating ? "提取中…" : "AI 提取"}
              </button>
            </div>
          </div>
          <div>
            <label className="form-label" htmlFor="prompt-body">提示词正文</label>
            <MarkdownEditor
              id="prompt-body"
              value={body}
              onChange={setBody}
              disabled={saving}
              readOnly={generating}
              required
              maxLength={20000}
              placeholder="支持 Markdown"
              rows={6}
              textareaClassName="field"
            />
          </div>
          <div>
            <span className="form-label">文件夹</span>
            <div className="flex items-center gap-2">
              <FolderPicker folders={options} value={folderId} onChange={setFolderId} disabled={saving}
                triggerClassName="min-w-0 flex-1 min-h-11" />
              <button type="button" className="btn btn-secondary shrink-0 min-h-11" disabled={saving}
                aria-haspopup="dialog" onClick={() => { setParentId(folderId); setCreatingFolder(true); }}>新建</button>
            </div>
          </div>
          <div>
            <label className="form-label" htmlFor="prompt-tag">标签</label>
            {tags.length > 0 && <div className="prompt-meta mb-2">
              {tags.map(tag => <button className="chip chip-active" key={tag} type="button"
                aria-label={`移除标签 ${tag}`} onClick={() => setTags(tags.filter(name => name !== tag))}>
                <span className="truncate">{tag}</span><CloseIcon />
              </button>)}
            </div>}
            <div className="flex gap-2">
              <input className="field min-w-0" id="prompt-tag" value={draft} maxLength={20} disabled={tags.length >= 8}
                placeholder={tags.length >= 8 ? "已添加 8 个标签" : "按回车添加，最多 8 个"}
                onChange={event => setDraft(event.target.value)}
                onKeyDown={event => {
                  if (event.key === "Enter" && !event.nativeEvent.isComposing && event.keyCode !== 229) {
                    event.preventDefault();
                    addTag(draft);
                  }
                }} />
              <button className="btn btn-secondary shrink-0" type="button" disabled={!draft.trim()} onClick={() => addTag(draft)}>添加</button>
            </div>
            {tags.length < 8 && choices.length > 0 && <div className="prompt-meta mt-2">
              {choices.map(name => <button type="button" className="chip" key={name} onClick={() => addTag(name)}>
                <span className="truncate">{name}</span>
              </button>)}
            </div>}
          </div>
          </fieldset>
        </div>
        <footer>
          {error && <span role="alert" className="text-sm text-accent">{error}</span>}
          <button type="button" className="btn btn-secondary ml-auto" disabled={saving} onClick={requestClose}>取消</button>
          <button type="submit" className="btn btn-primary" disabled={saving || generating}>{saving ? "保存中…" : "保存"}</button>
        </footer>
      </form>
      {confirmTitle && <Confirm title="覆盖当前标题" danger={false} confirmLabel="覆盖"
        message="提取成功后，AI 生成的标题会替换当前标题。"
        onCancel={() => setConfirmTitle(false)}
        onConfirm={() => { setConfirmTitle(false); void extractTitle(); }} />}
      {confirmDiscard && <Confirm title="放弃未保存的修改？" danger cancelLabel="继续编辑" confirmLabel="放弃"
        message="关闭后，当前尚未保存的更改将会丢失。"
        onCancel={() => setConfirmDiscard(false)}
        onConfirm={() => { setConfirmDiscard(false); onClose(); }} />}
      {creatingFolder && <FolderDialog mode="create" hint="可选择上级文件夹，创建完成后自动选中。"
        parentPicker={<FolderPicker folders={options} value={parentId} onChange={setParentId}
          ariaLabel="选择新建文件夹的上级" rootLabel="根目录" />}
        onCancel={() => setCreatingFolder(false)} onSubmit={createFolder} />}
    </Modal>
  );
}
