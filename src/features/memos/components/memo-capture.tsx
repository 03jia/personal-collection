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

export type MemoCaptureProps = {
  userId: string;
  onSaved: (memo: Memo) => void;
  tagSuggestions?: MemoTagSuggestion[];
  onTagCreated?: (tag: string) => void;
  active?: boolean;
};

export type MemoCaptureInput = { body: string; tags: string[] };

export function MemoCapture({
  userId,
  onSaved,
  tagSuggestions = [],
  onTagCreated,
  active = true,
  title,
  inputLabel,
  countLabel,
  placeholder,
  submitLabel,
  onSubmit,
  draftEntry,
}: MemoCaptureProps & {
  title: string;
  inputLabel: string;
  countLabel: string;
  placeholder: string;
  submitLabel: string;
  onSubmit: (input: MemoCaptureInput) => Promise<ActionResult<{ memo: Memo }>>;
  draftEntry: "note" | "todo";
}) {
  const { body, tags, setBody, setTags, clearDraft, storageStatus, ready } = useMemoDraft(userId, draftEntry);
  const [saving, setSaving] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const submittingRef = useRef(false);
  const titleId = useId();
  const hintId = useId();
  const draftHintId = useId();

  useEffect(() => {
    if (active && ready && !saving) textareaRef.current?.focus();
  }, [active, ready, saving]);

  useEffect(() => {
    const field = textareaRef.current;
    if (!field || !active) return;
    field.style.height = "auto";
    field.style.height = `${field.scrollHeight}px`;
  }, [active, body]);

  async function submit() {
    if (submittingRef.current || !body.trim()) return;
    submittingRef.current = true;
    setSaving(true);
    try {
      const result = await onSubmit({ body, tags });
      if (!result.ok) {
        notifyFailure(result);
        return;
      }
      onSaved(result.memo);
      clearDraft();
    } catch {
      notifyFailure({ message: "随记暂时无法保存，请重试" });
    } finally {
      submittingRef.current = false;
      setSaving(false);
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
        ref={textareaRef}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey) return;
          if (event.nativeEvent.isComposing) return;
          event.preventDefault();
          void submit();
        }}
        disabled={saving || !ready}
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
      />
      <p id={draftHintId} role="status" className="memo-capture-hint mt-2">
        {storageStatus === "restored" ? "已恢复此设备上的草稿；退出登录会清除"
          : storageStatus === "saved" ? "草稿已保存在此设备；退出登录会清除"
          : storageStatus === "unavailable" ? "本机草稿暂不可用，请先保存随记，避免刷新后丢失"
          : "草稿仅保存在此设备，退出登录会清除"}
      </p>
      <div className="memo-capture-footer">
        <p id={hintId} className="memo-capture-hint">
          <kbd>Enter</kbd> 保存 <span aria-hidden>·</span> <kbd>Shift+Enter</kbd> 换行
        </p>
        <button type="button" className="btn btn-primary btn-sm" disabled={saving || !body.trim()} onClick={() => void submit()}>
          {saving ? "保存中…" : submitLabel}
        </button>
      </div>
    </section>
  );
}
