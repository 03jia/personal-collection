"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { CloseIcon, CopyIcon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { notifyFailure } from "@/lib/action-feedback";
import { normalizeTermKey, parseTermMeta } from "@/lib/term-meta";
import type { Bookmark } from "@/server/db/bookmarks";
import { importTermsAction } from "../actions";
import { parseTermImportInput, TERM_EXTRACTION_PROMPT } from "../import-parse";
import { copyInstruction } from "./term-controls";

export function TermImportDialog({ known, partial, onClose, onImported }: {
  known: Bookmark[];
  partial: boolean;
  onClose: () => void;
  onImported: () => void;
}) {
  const [raw, setRaw] = useState("");
  const [preview, setPreview] = useState<ReturnType<typeof parseTermImportInput>>();
  const [selected, setSelected] = useState(new Set<number>());
  const [mode, setMode] = useState<"skip" | "overwrite">("skip");
  const [saving, setSaving] = useState(false);
  const [reading, setReading] = useState(false);
  const lock = useRef(false);
  const items = preview?.items ?? [];
  const existing = new Set(known.map(term =>
    term.externalId ?? normalizeTermKey(term.title, parseTermMeta(term.meta).en),
  ));
  const seen = new Set<string>();
  const statuses = items.map((item, index) => {
    const duplicate = seen.has(item.externalId);
    if (selected.has(index)) seen.add(item.externalId);
    if (duplicate) return "本批重复";
    return existing.has(item.externalId) ? "已存在" : "新增";
  });

  async function readFile(file: File) {
    setReading(true);
    try {
      setRaw(await file.text());
    } catch {
      notifyFailure({ message: "读取文件失败，请粘贴文本重试" });
    } finally {
      setReading(false);
    }
  }

  function parse() {
    const result = parseTermImportInput(raw);
    setPreview(result);
    setSelected(new Set(result.items.map((_, index) => index)));
  }

  async function submit() {
    if (lock.current || !selected.size) return;
    lock.current = true;
    setSaving(true);
    try {
      const entries = items.filter((_, index) => selected.has(index));
      const result = await importTermsAction({ entries, conflictMode: mode });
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

  return <Modal labelledBy="term-import-title" className="modal-backdrop"
    dismissOnBackdrop={!saving} onEscape={saving ? undefined : onClose}>
    <div className="modal-panel sheet-in prompt-dialog term-dialog" aria-busy={saving}>
      <header>
        <h2 className="modal-title" id="term-import-title">批量导入术语</h2>
        <button type="button" className="icon-button" aria-label="关闭" disabled={saving} onClick={onClose}><CloseIcon size={18} /></button>
      </header>
      <div className="prompt-scroll">
        <fieldset className="min-w-0 space-y-4" disabled={saving || reading}>
          {!items.length ? <>
            <p className="modal-hint">把提炼提示词发给 AI，再粘贴返回的 JSON 或 Markdown。每次最多导入 100 条。</p>
            <button type="button" className="btn btn-secondary" onClick={() =>
              copyInstruction(TERM_EXTRACTION_PROMPT, "已复制专业术语提炼 Prompt")}><CopyIcon />复制专业术语提炼 Prompt</button>
            <div>
              <label className="form-label" htmlFor="term-input">JSON 或 Markdown</label>
              <textarea id="term-input" className="field" rows={9} value={raw}
                onChange={event => { setRaw(event.target.value); setPreview(undefined); }} />
            </div>
            <input type="file" aria-label="选择术语文件" accept=".json,.md" className="max-w-full text-sm"
              onChange={event => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) { setPreview(undefined); void readFile(file); }
              }} />
          </> : <>
            <p className="text-sm" role="status">
              共 {items.length} 条 · 新增 {statuses.filter(s => s === "新增").length} 条 · 已存在 {statuses.filter(s => s === "已存在").length} 条
            </p>
            {partial && <p className="modal-hint">仅与已加载的术语比对，最终结果以导入时的查重为准。</p>}
            {statuses.includes("本批重复") && <p className="modal-hint">同批重名只导入勾选的第一条。</p>}
            <div className="flex flex-wrap gap-x-4 text-sm">
              <label className="term-option"><input type="radio" name="conflict" checked={mode === "skip"}
                onChange={() => setMode("skip")} />跳过已存在</label>
              <label className="term-option"><input type="radio" name="conflict" checked={mode === "overwrite"}
                onChange={() => setMode("overwrite")} />覆盖更新</label>
            </div>
          </>}
          {!!preview?.errors.length && <div role="alert" className="text-sm text-accent">
            {preview.errors.map(error => <p key={error}>{error}</p>)}
          </div>}
          {!!items.length && <div>
            <label className="term-option text-sm"><input type="checkbox" checked={selected.size === items.length}
              onChange={event => setSelected(new Set(event.target.checked ? items.map((_, index) => index) : []))} />
              全选（已选 {selected.size}）</label>
            {items.map((item, index) =>
              <label className="term-option term-import-row" key={index}>
                <input type="checkbox" checked={selected.has(index)} aria-label={`导入 ${item.title}`}
                  onChange={() => {
                    const next = new Set(selected);
                    if (next.has(index)) next.delete(index);
                    else next.add(index);
                    setSelected(next);
                  }} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{item.title} {item.meta.en}</span>
                  <span className="block truncate text-xs text-muted">{item.folderPath.join(" / ")} {item.summary}</span>
                </span>
                <span className="text-sm text-muted">{statuses[index]}</span>
              </label>)}
          </div>}
        </fieldset>
      </div>
      <footer>
        <button className="btn btn-secondary" type="button" disabled={saving}
          onClick={items.length ? () => setPreview(undefined) : onClose}>{items.length ? "重新编辑" : "取消"}</button>
        {items.length ? <button type="button" className="btn btn-primary ml-auto" onClick={submit} disabled={saving || !selected.size}>
          {saving ? "导入中…" : "确认导入"}
        </button> : <button type="button" className="btn btn-primary ml-auto" onClick={parse}
          disabled={!raw.trim() || reading}>{reading ? "读取中…" : "解析预览"}</button>}
      </footer>
    </div>
  </Modal>;
}
