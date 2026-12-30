"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Confirm } from "@/components/confirm";
import { ChevronDownIcon, CloseIcon, CopyIcon, UploadIcon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { folderPathLabel, folderPathOf, folderRowsInTreeOrder } from "@/features/collection/folders";
import { notifyFailure } from "@/lib/action-feedback";
import { normalizeTermKey, parseTermMeta, type TermMeta } from "@/lib/term-meta";
import type { Bookmark, Folder } from "@/server/db/bookmarks";
import { importTermsAction } from "../actions";
import { parseTermImportInput, TERM_EXTRACTION_PROMPT } from "../import-parse";
import { copyInstruction } from "./term-controls";

const markdownExample = `## 懒加载 (Lazy Loading)
- 领域：前端/性能
- 解释：图片快进入屏幕时才加载。
- 指令：延后加载屏幕外的图片，并预留尺寸。`;
const jsonExample = JSON.stringify([{
  title: "懒加载", en: "Lazy Loading", domain: "前端/性能",
  summary: "图片快进入屏幕时才加载。", prompt: "延后加载屏幕外的图片，并预留尺寸。",
}], null, 2);

function ImportDetails({ summary, note, tags, meta }: {
  summary: string | null;
  note: string | null;
  tags: string[];
  meta: TermMeta;
}) {
  return <>
    {Object.entries({
      解释: summary, 指令: note, 标签: tags.join("、"), 适用场景: meta.whenToUse, 注意事项: meta.caution,
      别名: meta.aliases?.join("、"), 相关术语: meta.related?.join("、"), 案例: meta.example,
    }).map(([label, value]) => value && <p key={label}><strong>{label}</strong>　{value}</p>)}
  </>;
}

export function TermImportDialog({ userId, known, folders, partial, onClose, onImported }: {
  known: Bookmark[];
  folders: Folder[];
  partial: boolean;
  userId: string;
  onClose: () => void;
  onImported: () => void;
}) {
  const [raw, setRaw] = useState("");
  const [preview, setPreview] = useState<ReturnType<typeof parseTermImportInput>>();
  const [selected, setSelected] = useState(new Set<number>());
  const [mode, setMode] = useState<"skip" | "overwrite">("skip");
  const [destination, setDestination] = useState("");
  const [saving, setSaving] = useState(false);
  const [reading, setReading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [replacement, setReplacement] = useState<File>();
  const lock = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const selectAll = useRef<HTMLInputElement>(null);
  const items = preview?.items ?? [];
  const reviewing = items.length > 0;
  const domains = useMemo(() => folderRowsInTreeOrder(folders).filter(row => row.depth < 8), [folders]);
  const target = destination ? folderPathOf(folders, destination).map(folder => folder.name) : [];
  const existing = useMemo(() => new Map(known.map(term => [
    term.externalId ?? normalizeTermKey(term.title, parseTermMeta(term.meta).en), term,
  ])), [known]);
  // 与事务一致，同一批同名术语只计算勾选的第一条。
  const seen = new Set<string>();
  const rows = items.map((item, index) => {
    const old = existing.get(item.externalId);
    const checked = selected.has(index);
    const repeated = seen.has(item.externalId);
    if (checked) seen.add(item.externalId);
    const status = !checked ? "未选" : repeated ? "本批重复" : old
      ? mode === "overwrite" ? "更新" : "已存在"
      : partial ? "待查重" : "新增";
    return { item: target.length ? { ...item, folderPath: target } : item, old, checked, status };
  });
  const updates = rows.filter(row => row.status === "更新").length;
  const skipped = rows.filter(row => row.status === "本批重复" || row.status === "已存在").length;
  const pending = selected.size - skipped;
  const hasConflicts = partial || rows.some(row => row.old);

  useEffect(() => {
    if (selectAll.current) selectAll.current.indeterminate = selected.size > 0 && selected.size < items.length;
  }, [selected, items.length]);
  useEffect(() => {
    if (reviewing) selectAll.current?.focus();
  }, [reviewing]);

  function requestClose() {
    if (lock.current || reading) return;
    if (raw.trim()) setDiscard(true);
    else onClose();
  }

  function parse(text: string) {
    const result = parseTermImportInput(text);
    setPreview(result);
    setMode("skip");
    setDestination("");
    setSelected(new Set(result.items.map((_, index) => index)));
  }

  async function readFile(file: File) {
    setReplacement(undefined);
    setReading(true);
    try {
      const text = await file.text();
      setRaw(text);
      parse(text);
    } catch {
      notifyFailure({ message: "读取文件失败，请粘贴文本重试" });
    } finally {
      setReading(false);
    }
  }

  function chooseFile(files: FileList | null) {
    if (!files?.length || reading) return;
    if (files.length > 1) return notifyFailure({ message: "请一次选择一个术语文件" });
    if (raw.trim()) setReplacement(files[0]);
    else void readFile(files[0]);
  }

  async function submit() {
    if (lock.current || !pending) return;
    lock.current = true;
    setSaving(true);
    try {
      const entries = rows.filter(row => row.checked).map(row => row.item);
      const result = await importTermsAction(userId, { entries, conflictMode: mode });
      if (!result.ok) return notifyFailure(result);
      toast.success(`新增 ${result.created} 条，更新 ${result.updated} 条，跳过 ${result.skipped} 条，新建 ${result.foldersCreated} 个领域`);
      onImported();
      onClose();
    } catch {
      notifyFailure({ message: "导入失败，请重试" });
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }

  const errors = !!preview?.errors.length && <div role="alert" className="term-import-errors">
    {preview.errors.map(error => <p key={error}>{error}</p>)}
  </div>;

  return <Modal labelledBy="term-import-title" className="modal-backdrop"
    dismissOnBackdrop={!saving && !reading} onEscape={requestClose}>
    <div className="modal-panel sheet-in prompt-dialog term-dialog term-import" aria-busy={saving || reading}>
      <header>
        <h2 className="modal-title" id="term-import-title">{reviewing ? "核对导入内容" : "批量导入术语"}</h2>
        <button type="button" className="icon-button" aria-label="关闭" disabled={saving || reading} onClick={requestClose}><CloseIcon size={18} /></button>
      </header>
      {!reviewing ? <div className="prompt-scroll">
        <fieldset className="min-w-0 space-y-4" disabled={reading}>
          <input ref={fileInput} type="file" aria-label="选择术语文件" accept=".json,.md,.markdown" hidden
            onChange={event => { chooseFile(event.target.files); event.target.value = ""; }} />
          <button type="button" className="term-drop" data-dragging={dragging}
            onClick={() => fileInput.current?.click()}
            onDragOver={event => { event.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={event => { event.preventDefault(); setDragging(false); chooseFile(event.dataTransfer.files); }}>
            <UploadIcon size={22} />
            <span>{reading ? "正在读取…" : <>选择文件<span className="hidden sm:inline">或拖到这里</span></>}</span>
            <span className="text-xs text-muted">JSON、Markdown · 每次最多 100 条</span>
          </button>
          <div>
            <div className="term-field-head">
              <label className="form-label" htmlFor="term-input">粘贴 JSON 或 Markdown</label>
              <button type="button" className="term-text-button ml-auto"
                onClick={() => copyInstruction(jsonExample, "已复制 JSON 示例")}>复制 JSON 示例</button>
            </div>
            <textarea id="term-input" className="field" rows={6} value={raw} spellCheck={false}
              placeholder={markdownExample} aria-label="JSON 或 Markdown"
              onChange={event => { setRaw(event.target.value); setPreview(undefined); }} />
            {errors}
            <p className="modal-hint">每条需包含名称、解释和指令。确认后才会写入。</p>
          </div>
          <div className="term-import-help">
            <span className="text-sm text-muted">从对话中提取术语</span>
            <button type="button" className="btn btn-secondary btn-sm" aria-label="复制专业术语提炼 Prompt"
              onClick={() => copyInstruction(TERM_EXTRACTION_PROMPT, "已复制专业术语提炼 Prompt")}><CopyIcon />复制提炼提示词</button>
          </div>
        </fieldset>
      </div> : <div className="term-review">
        <fieldset disabled={saving} className="term-review-tools">
          {!!domains.length && <label className="flex items-center gap-4 text-sm text-muted">
            <span className="shrink-0">导入领域</span>
            <select className="select min-w-0 flex-1" aria-label="导入领域" value={destination} onChange={event => setDestination(event.target.value)}>
              <option value="">沿用各条术语的领域</option>
              {domains.map(domain => <option key={domain.id} value={domain.id}>统一放入 {domain.path}</option>)}
            </select>
          </label>}
          {hasConflicts && <div className="flex flex-wrap items-center gap-x-4 text-sm">
            <span className="text-muted">同名术语</span>
            <label className="term-option"><input type="radio" name="conflict" checked={mode === "skip"}
              onChange={() => setMode("skip")} />跳过已存在</label>
            <label className="term-option"><input type="radio" name="conflict" checked={mode === "overwrite"}
              onChange={() => setMode("overwrite")} />覆盖更新</label>
          </div>}
          {mode === "overwrite" && hasConflicts && <p className="text-sm text-accent">覆盖将替换原有解释、指令、标签和进阶信息。未指定领域时保留原位置。</p>}
          {partial && <p className="text-sm text-muted">仅比对已加载的术语，其余在导入时查重。</p>}
          <div className="term-review-count">
            <label className="term-option"><input type="checkbox" ref={selectAll} checked={selected.size === items.length}
              onChange={event => setSelected(new Set(event.target.checked ? items.map((_, index) => index) : []))} />
              全选（{items.length}）</label>
            <span role="status">{partial ? "待查重" : "新增"} {pending - updates} · 更新 {updates} · 跳过 {skipped}</span>
          </div>
        </fieldset>
        <div className="prompt-scroll term-review-list">
          {errors}
          {rows.some(row => row.status === "本批重复") && <p className="modal-hint">同批重名只导入勾选的第一条。</p>}
          {rows.map(({ item, checked, status, old }, index) =>
            <div className="term-import-row" key={index}>
              <label className="term-option">
                <input type="checkbox" checked={checked} disabled={saving} aria-label={`导入 ${item.title}`}
                  onChange={() => {
                    const next = new Set(selected);
                    if (checked) next.delete(index);
                    else next.add(index);
                    setSelected(next);
                  }} />
              </label>
              <details className="min-w-0 flex-1">
                <summary>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{item.title} <span className="term-en">{item.meta.en}</span></span>
                    <span className="block truncate text-xs text-muted">
                      {item.folderPath.join(" / ") || (old ? folderPathLabel(folders, old.folderId) : "未分类")} · {item.summary}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm" data-status={status}>{status}</span>
                  <ChevronDownIcon />
                </summary>
                <div className="term-import-detail">
                  <p>领域　{item.folderPath.join(" / ") || (old ? "保留原领域" : "未分类")}</p>
                  <ImportDetails {...item} />
                  {old && <div className="mt-2 border-t border-border pt-2 text-muted">
                    <p>库中原文 · {old.title} · {folderPathLabel(folders, old.folderId)}</p>
                    <ImportDetails {...old} meta={parseTermMeta(old.meta)} />
                  </div>}
                </div>
              </details>
            </div>)}
        </div>
      </div>}
      <footer>
        <button className="btn btn-ghost" type="button" disabled={saving || reading}
          onClick={reviewing ? () => setPreview(undefined) : requestClose}>{reviewing ? "重新编辑" : "取消"}</button>
        {reviewing ? <button type="button" className="btn btn-primary ml-auto" onClick={submit} disabled={saving || !pending}>
          {saving ? "导入中…" : !pending ? "无可导入项" : partial ? `提交查重并导入 ${selected.size} 条` : `确认导入 ${pending} 条`}
        </button> : <button type="button" className="btn btn-primary ml-auto" onClick={() => parse(raw)}
          disabled={!raw.trim() || reading}>{reading ? "读取中…" : "解析预览"}</button>}
      </footer>
    </div>
    {discard && <Confirm title="放弃本次导入？" message="当前输入和勾选将丢失，术语库未发生更改。"
      confirmLabel="放弃" cancelLabel="继续导入" onConfirm={onClose} onCancel={() => setDiscard(false)} />}
    {replacement && <Confirm title="用文件替换当前输入？" message="已粘贴的内容将被替换。"
      confirmLabel="替换" onConfirm={() => void readFile(replacement)} onCancel={() => setReplacement(undefined)} />}
  </Modal>;
}
