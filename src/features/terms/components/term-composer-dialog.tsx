"use client";

import { useState } from "react";
import { toast } from "sonner";
import { CloseIcon, CopyIcon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { clearCollectionCache } from "@/features/collection/components/collection-cache";
import { createPromptAction } from "@/features/prompts/actions";
import { notifyFailure } from "@/lib/action-feedback";
import { broadcastChange } from "@/lib/cache-sync";
import type { Bookmark } from "@/server/db/bookmarks";
import { COMPOSE_TEMPLATES, composeTermsPrompt, type ComposeTemplateKey } from "../compose";
import { copyInstruction } from "./term-controls";

export function TermComposerDialog({ terms, userId, onRemove, onClose }: {
  terms: Bookmark[];
  userId: string;
  onRemove: (term: Bookmark) => void;
  onClose: () => void;
}) {
  const [template, setTemplate] = useState<ComposeTemplateKey>("general");
  const [customContext, setContext] = useState("");
  const [includeDiscipline, setDiscipline] = useState(true);
  const [includeCaution, setCaution] = useState(true);
  const [saving, setSaving] = useState(false);
  const prompt = composeTermsPrompt(terms, { template, includeDiscipline, includeCaution, customContext });

  async function save() {
    if (saving) return;
    setSaving(true);
    try {
      const result = await createPromptAction(userId, { ...prompt, folderId: null });
      if (!result.ok) return notifyFailure(result);
      clearCollectionCache();
      broadcastChange(userId, "prompt");
      toast.success("已保存到 Prompts");
      onClose();
    } catch {
      notifyFailure({ message: "保存失败，请重试" });
    } finally {
      setSaving(false);
    }
  }

  return <Modal labelledBy="term-compose" className="modal-backdrop" dismissOnBackdrop={!saving}
    onEscape={saving ? undefined : onClose}>
    <div className="modal-panel sheet-in prompt-dialog term-dialog" aria-busy={saving}>
      <header>
        <h2 id="term-compose" className="modal-title">组合生成 Prompt</h2>
        <button type="button" className="icon-button" aria-label="关闭" disabled={saving} onClick={onClose}><CloseIcon size={18} /></button>
      </header>
      <div className="prompt-scroll">
        <fieldset className="space-y-4 min-w-0" disabled={saving}>
          <div className="term-tags">{terms.map(term =>
            <button key={term.id} type="button" className="chip" aria-label={`移除 ${term.title}`}
              onClick={() => onRemove(term)}><span className="truncate">{term.title}</span><CloseIcon /></button>)}</div>
          <div>
            <label className="form-label" htmlFor="term-template">场景模板</label>
            <select id="term-template" className="select w-full" value={template}
              onChange={event => setTemplate(event.target.value as ComposeTemplateKey)}>
              {Object.entries(COMPOSE_TEMPLATES).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
            </select>
          </div>
          <div>
            <label className="form-label" htmlFor="term-context">补充当前项目/任务背景</label>
            <textarea className="field" rows={3} id="term-context" value={customContext}
              onChange={event => setContext(event.target.value)} maxLength={4000} />
          </div>
          <div className="flex flex-wrap gap-x-5 text-sm">
            <label className="term-option"><input type="checkbox" checked={includeDiscipline}
              onChange={event => setDiscipline(event.target.checked)} />附带工程执行纪律</label>
            <label className="term-option"><input type="checkbox" checked={includeCaution}
              onChange={event => setCaution(event.target.checked)} />带入术语注意事项</label>
          </div>
          <div className="term-instruction">
            <h3 className="form-label">{prompt.title}</h3>
            <p>{prompt.body}</p>
          </div>
        </fieldset>
      </div>
      <footer>
        <button type="button" disabled={saving} className="btn btn-secondary" onClick={() => copyInstruction(prompt.body)}>
          <CopyIcon />复制完整指令
        </button>
        <button type="button" className="btn btn-primary ml-auto" disabled={saving} onClick={save}>
          {saving ? "保存中…" : "保存到 Prompts"}
        </button>
      </footer>
    </div>
  </Modal>;
}
