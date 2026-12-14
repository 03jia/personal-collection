"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowUpRightIcon, PenIcon } from "@/components/icons";
import type { ActionResult } from "@/features/memos/actions";
import { extractFirstUrl } from "@/features/memos/parse";
import type { Memo } from "@/server/db/memos";
import { notifyFailure } from "@/lib/action-feedback";
import { siteDomain } from "@/lib/validation";
import { MemoTagPicker, type MemoTagSuggestion } from "./memo-tag-picker";
import { useMemoDraft } from "./use-memo-draft";
import type { LocalMemoInput } from "../local-outbox";

export type MemoCaptureProps = {
  userId: string;
  saveLocal: (input: LocalMemoInput) => Promise<ActionResult<{ memo: Memo }>>;
  tagSuggestions?: MemoTagSuggestion[];
  onTagCreated?: (tag: string) => void;
  active?: boolean;
  /** 弹窗用它把初始焦点放进正文。 */
  fieldRef?: React.RefObject<HTMLTextAreaElement | null>;
  /** 本机保存期间为 true，弹窗据此暂不允许关闭。 */
  onSaved?: () => void;
  onSavingChange?: (saving: boolean) => void;
};

export type MemoCaptureInput = { body: string; tags: string[] };

export function MemoCapture({
  userId,
  saveLocal,
  tagSuggestions = [],
  onTagCreated,
  active = true,
  fieldRef,
  onSaved,
  onSavingChange,
  title,
  inputLabel,
  countLabel,
  placeholder,
  submitLabel,
  status,
  draftEntry,
}: MemoCaptureProps & {
  title: string;
  inputLabel: string;
  countLabel: string;
  placeholder: string;
  submitLabel: string;
  status: "note" | "inbox";
  draftEntry: "note" | "todo";
}) {
  const { body, tags, setBody, setTags, clearDraft, storageStatus, ready } = useMemoDraft(userId, draftEntry);
  const [saving, setSaving] = useState(false);
  const [tagPickerOpen, setTagPickerOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const submittingRef = useRef(false);
  const titleId = useId();
  const hintId = useId();
  const draftHintId = useId();

  useEffect(() => {
    const field = textareaRef.current;
    if (!field || !active) return;
    field.style.height = "auto";
    field.style.height = `${field.scrollHeight}px`;
  }, [active, body]);

  useEffect(() => {
    setTagPickerOpen(false);
  }, [active]);

  async function submit() {
    if (submittingRef.current || !body.trim()) return;
    submittingRef.current = true;
    setSaving(true);
    onSavingChange?.(true);
    try {
      const result = await saveLocal({ body, tags, status });
      if (!result.ok) {
        notifyFailure(result);
        return;
      }
      clearDraft();
      setTagPickerOpen(false);
      onSaved?.();
    } catch {
      notifyFailure({ message: "本机暂时无法保存，请保留当前输入后重试" });
    } finally {
      submittingRef.current = false;
      setSaving(false);
      onSavingChange?.(false);
    }
  }

  const sourceUrl = extractFirstUrl(body);

  return (
    <section className="memo-capture" aria-labelledby={titleId} aria-busy={saving}>
      <div className="memo-capture-heading">
        <h2 id={titleId}><PenIcon size={15} />{title}</h2>
        <span aria-label={countLabel} className="memo-tag-count">{body.length} / 5000</span>
      </div>
      <textarea
        ref={(node) => {
          textareaRef.current = node;
          if (fieldRef) fieldRef.current = node;
        }}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        disabled={saving}
        readOnly={!ready}
        rows={3}
        maxLength={5000}
        aria-label={inputLabel}
        aria-describedby={`${hintId} ${draftHintId}`}
        placeholder={placeholder}
        className="memo-capture-field"
      />
      {sourceUrl && <p className="memo-capture-source"><ArrowUpRightIcon size={14} />来源：{siteDomain(sourceUrl)}</p>}
      <MemoTagPicker
        tags={tags}
        suggestions={tagSuggestions}
        onChange={setTags}
        onTagCreated={onTagCreated}
        disabled={saving || !ready}
        draftHintId={draftHintId}
        storageStatus={storageStatus}
        open={tagPickerOpen}
        onOpenChange={setTagPickerOpen}
      />

      <div className="memo-capture-footer">
        <p id={hintId} className="memo-capture-hint">
          <kbd>Enter</kbd> 换行 <span aria-hidden>·</span> 点击按钮保存
        </p>
        <button type="button" className="btn btn-primary btn-sm" disabled={saving || !body.trim()} onClick={() => void submit()}>
          {saving ? "本机保存中…" : submitLabel}
        </button>
      </div>
    </section>
  );
}
