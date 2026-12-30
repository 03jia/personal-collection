"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Confirm } from "@/components/confirm";
import { ChevronDownIcon, CloseIcon, PlusIcon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { TagInput } from "@/components/tag-input";
import { FolderDialog } from "@/features/collection/components/folder-dialog";
import { FolderPicker } from "@/features/collection/components/folder-picker";
import { createFolderAction } from "@/features/sites/actions";
import { notifyFailure } from "@/lib/action-feedback";
import { normalizeTermKey, parseTermMeta } from "@/lib/term-meta";
import type { Bookmark, Folder } from "@/server/db/bookmarks";
import { createTermAction, updateTermAction } from "../actions";

function splitNames(value: string) {
  return [...new Set(value.split(/[,，、;；\n]/).map(name => name.trim()).filter(Boolean))];
}

export function TermEditorDialog({ userId, term, known, folders, defaultFolder, defaultTag, suggestions, onFoldersChanged, onClose, onSaved }: {
  term: Bookmark | null;
  known: Bookmark[];
  folders: Folder[];
  defaultFolder: string | null;
  defaultTag: string | null;
  suggestions: string[];
  onFoldersChanged: () => void;
  userId: string;
  onClose: () => void;
  onSaved: (item: Bookmark) => void;
}) {
  const [initial, setInitial] = useState(() => {
    const meta = parseTermMeta(term?.meta);
    return {
      title: term?.title ?? "", en: meta.en ?? "", summary: term?.summary ?? "", note: term?.note ?? "",
      whenToUse: meta.whenToUse ?? "", caution: meta.caution ?? "", example: meta.example ?? "",
      aliases: meta.aliases?.join("、") ?? "", related: meta.related?.join("、") ?? "",
      tags: term?.tags ?? (defaultTag ? [defaultTag] : []), folderId: term ? term.folderId : defaultFolder,
    };
  });
  const [fields, setFields] = useState(initial);
  const [advanced, setAdvanced] = useState(false);
  const [sequence, setSequence] = useState(0);
  const titleInput = useRef<HTMLInputElement>(null);
  const instruction = useRef<HTMLTextAreaElement>(null);
  const existing = useMemo(() => new Set(known.filter(item => item.id !== term?.id)
    .map(item => item.externalId ?? normalizeTermKey(item.title, parseTermMeta(item.meta).en))), [known, term]);
  const duplicate = !!fields.title.trim() && existing.has(normalizeTermKey(fields.title));
  const [draft, setDraft] = useState("");
  const [creating, setCreating] = useState(false);
  const [parentId, setParentId] = useState<string | null>(null);
  const [created, setCreated] = useState<Folder[]>([]);
  const [discard, setDiscard] = useState(false);
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const options = [...folders, ...created.filter(item => !folders.some(folder => folder.id === item.id))];

  useEffect(() => {
    if (sequence) titleInput.current?.focus();
  }, [sequence]);

  function insertTemplate() {
    const title = fields.title.trim();
    if (!title || fields.note.trim()) return;
    setFields({ ...fields, note: `请结合当前项目，判断「${title}」适用于哪些场景，给出具体做法、注意事项和验证步骤。` });
    instruction.current?.focus();
  }

  function requestClose() {
    if (lock.current) return;
    if (draft.trim() || JSON.stringify(fields) !== JSON.stringify(initial)) setDiscard(true);
    else onClose();
  }

  async function createFolder(name: string) {
    const result = await createFolderAction(userId, "term", name, parentId).catch(() =>
      ({ ok: false as const, message: "创建领域失败，请重试" }));
    if (!result.ok) {
      notifyFailure(result);
      return result;
    }
    setCreated(items => [...items, { id: result.id, name, parentId, position: options.length, count: 0 }]);
    setFields({ ...fields, folderId: result.id });
    setCreating(false);
    toast.success("已创建并选中领域");
    onFoldersChanged();
    return result;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (lock.current) return;
    if (duplicate) {
      titleInput.current?.focus();
      return;
    }
    const createNext = !term && (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "next";
    const { title, summary, note, folderId, tags, en, whenToUse, caution, example } = fields;
    if (!title.trim() || !summary.trim() || !note.trim()) {
      return notifyFailure({ message: "请填写术语名称、通俗解释和指令" });
    }
    const aliases = splitNames(fields.aliases);
    const related = splitNames(fields.related);
    if (aliases.length > 12 || aliases.some(name => name.length > 30)) {
      setAdvanced(true);
      return notifyFailure({ message: "口语别名最多 12 个，每个不超过 30 字" });
    }
    if (related.length > 10 || related.some(name => name.length > 40)) {
      setAdvanced(true);
      return notifyFailure({ message: "相关术语最多 10 个，每个不超过 40 字" });
    }
    const input = {
      title, summary, note, folderId, tags: [...new Set([...tags, draft.trim()].filter(Boolean))],
      meta: { en, whenToUse, caution, example, aliases, related },
    };
    lock.current = true;
    setSaving(true);
    try {
      const result = term ? await updateTermAction(userId, term.id, input) : await createTermAction(userId, input);
      if (!result.ok) return notifyFailure(result);
      toast.success(term ? "已保存修改" : `已创建「${result.bookmark.title}」`);
      onSaved(result.bookmark);
      if (createNext) {
        const next = { ...initial, folderId };
        setInitial(next);
        setFields(next);
        setDraft("");
        setAdvanced(false);
        setSequence(value => value + 1);
      } else onClose();
    } catch {
      notifyFailure({ message: "保存失败，请重试" });
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }

  function field(key: Exclude<keyof typeof fields, "tags" | "folderId">, label: string, maxLength: number, rows?: number, placeholder?: string) {
    const props = {
      id: `term-${key}`, className: "field", value: fields[key], maxLength, placeholder,
      required: key === "title" || key === "summary" || key === "note",
      onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        setFields({ ...fields, [key]: event.target.value }),
    };
    return <div className="min-w-0">
      <div className="term-field-head">
        <label className="form-label" htmlFor={props.id}>{label}</label>
        {props.required && <span className="term-required">必填</span>}
        {key === "note" && !fields.note.trim() && <button type="button" className="term-text-button ml-auto"
          onClick={insertTemplate} disabled={!fields.title.trim()}>填入指令模板</button>}
        {fields[key].length >= maxLength * 0.8 && <span className="ml-auto font-mono text-xs text-muted">
          {fields[key].length}/{maxLength}
        </span>}
      </div>
      {rows ? <textarea {...props} rows={rows} ref={key === "note" ? instruction : undefined} />
        : <input {...props} ref={key === "title" ? titleInput : undefined} data-autofocus={key === "title" || undefined}
          aria-invalid={key === "title" && duplicate} aria-describedby={key === "title" && duplicate ? "term-duplicate" : undefined} />}
      {key === "title" && duplicate && <p id="term-duplicate" className="mt-1 text-sm text-accent" role="alert">
        已有同名术语，请改名或编辑原条目。
      </p>}
    </div>;
  }

  return <Modal labelledBy="term-editor-title" className="modal-backdrop" dismissOnBackdrop={!saving}
    onEscape={saving ? undefined : requestClose}>
    <form className="modal-panel sheet-in prompt-dialog term-dialog term-editor" onSubmit={submit} aria-busy={saving}>
      <header>
        <h2 className="modal-title" id="term-editor-title">{term ? "编辑术语" : "新建术语"}</h2>
        <button type="button" className="icon-button" aria-label="关闭" disabled={saving} onClick={requestClose}><CloseIcon size={18} /></button>
      </header>
      <div className="prompt-scroll" key={sequence}>
        <fieldset className="min-w-0 space-y-4" disabled={saving}>
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            {field("title", "术语名称", 80, undefined, "如懒加载")}
            {field("en", "英文名 / 缩写", 120, undefined, "Lazy Loading")}
          </div>
          {field("summary", "通俗解释", 300, 2, "例如，图片快进入屏幕时才加载。")}
          {field("note", "可直接发给 AI 的指令", 4000, 3, "例如，延后加载屏幕外的图片，并预留尺寸。")}
          <div className="term-filing">
            <div className="min-w-0">
              <span className="form-label">所属领域</span>
              <div className="flex items-center gap-2">
                <FolderPicker folders={options} value={fields.folderId} onChange={folderId => setFields({ ...fields, folderId })}
                  triggerClassName="min-w-0 flex-1 min-h-11" ariaLabel="选择所属领域" disabled={saving} />
                <button className="btn btn-secondary" type="button" aria-haspopup="dialog" aria-label="新建领域" title="新建领域"
                  onClick={() => { setParentId(fields.folderId); setCreating(true); }}><PlusIcon /></button>
              </div>
            </div>
            <div className="min-w-0">
              <label className="form-label" htmlFor="term-tags">场景标签</label>
              <TagInput id="term-tags" tags={fields.tags} suggestions={suggestions} onDraftChange={setDraft}
                onChange={tags => setFields({ ...fields, tags })} disabled={saving} showAddButton placeholder="如打开太慢，回车添加" />
            </div>
          </div>
          <button className="term-disclosure" type="button" aria-expanded={advanced} aria-controls="term-advanced"
            onClick={() => setAdvanced(!advanced)}>进阶信息
            <span className="truncate text-xs text-muted" aria-hidden>场景、注意事项、别名、关联词和案例</span>
            <ChevronDownIcon className={advanced ? "rotate-180" : ""} /></button>
          <div id="term-advanced" hidden={!advanced} className="space-y-4">
            {field("whenToUse", "适用场景", 600, 3)}
            {field("caution", "注意事项与代价", 600, 3)}
            {field("aliases", "口语别名", 600, 2, "逗号或换行分隔，最多 12 个")}
            {field("related", "相关术语", 600, 2, "逗号或换行分隔，最多 10 个")}
            {field("example", "我的实践案例", 800, 3)}
          </div>
        </fieldset>
      </div>
      <footer>
        <button type="button" disabled={saving} className="btn btn-ghost mr-auto" onClick={requestClose}>取消</button>
        <button type="submit" disabled={saving || duplicate} className="btn btn-primary order-last">{saving ? "保存中…" : "保存"}</button>
        {!term && <button type="submit" value="next" disabled={saving || duplicate} className="btn btn-secondary">保存并继续</button>}
      </footer>
    </form>
    {discard && <Confirm title="放弃未保存的修改？" message="关闭后，未保存的更改将会丢失。"
      confirmLabel="放弃" cancelLabel="继续编辑" onConfirm={onClose} onCancel={() => setDiscard(false)} />}
    {creating && <FolderDialog mode="create" hint="可以选择上级领域，创建后自动选中。"
      parentPicker={<FolderPicker folders={options} value={parentId} onChange={setParentId}
        ariaLabel="选择新建领域的上级" rootLabel="根目录" />}
      onSubmit={createFolder} onCancel={() => setCreating(false)} />}
  </Modal>;
}
