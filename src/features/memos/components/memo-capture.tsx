"use client";

import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Confirm } from "@/components/confirm";
import { ArrowUpRightIcon, PenIcon, SparklesIcon } from "@/components/icons";
import { MarkdownEditor } from "@/components/markdown-editor";
import type { ActionResult } from "@/features/memos/actions";
import { extractFirstUrl } from "@/features/memos/parse";
import { MEMO_TITLE_MAX } from "@/features/memos/schema";
import { generateTitleAction } from "@/features/settings/actions";
import type { Memo } from "@/server/db/memos";
import { notifyFailure } from "@/lib/action-feedback";
import { titleContentError } from "@/lib/title-content";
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

export type MemoCaptureInput = { title?: string | null; body: string; tags: string[] };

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
  const { title: memoTitle, body, tags, setTitle: setMemoTitle, setBody, setTags, clearDraft, storageStatus, ready } = useMemoDraft(userId, draftEntry);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [confirmTitle, setConfirmTitle] = useState(false);
  const [tagPickerOpen, setTagPickerOpen] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const submittingRef = useRef(false);
  const mounted = useRef(false);
  const titleId = useId();
  const titleInputId = useId();
  const bodyInputId = useId();
  const hintId = useId();
  const draftHintId = useId();

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (previewing || !active) return;
    const field = textareaRef.current;
    if (!field) return;
    field.style.height = "auto";
    field.style.height = `${field.scrollHeight}px`;
  }, [active, body, previewing]);

  useEffect(() => {
    setTagPickerOpen(false);
  }, [active]);

  async function extractTitle() {
    if (generating || saving) return;
    setGenerating(true);
    try {
      const result = await generateTitleAction({ kind: "memo", content: body });
      if (!mounted.current) return;
      if (!result.ok) return notifyFailure(result);
      if (!result.value) return notifyFailure({ message: "未提取到标题，请手动填写" });
      setMemoTitle(result.value);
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
    if (memoTitle.trim()) setConfirmTitle(true);
    else void extractTitle();
  }

  async function submit() {
    if (submittingRef.current || generating || !body.trim()) return;
    submittingRef.current = true;
    setSaving(true);
    onSavingChange?.(true);
    try {
      const result = await saveLocal({ title: memoTitle.trim() || null, body, tags, status });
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
    <section className="memo-capture" aria-labelledby={titleId} aria-busy={saving || generating}>
      <div className="memo-capture-heading">
        <h2 id={titleId}><PenIcon size={15} />{title}</h2>
        <span aria-label={countLabel} className="memo-tag-count">{body.length} / 5000</span>
      </div>
      <div className="mt-4">
        <label htmlFor={titleInputId} className="form-label">标题（可选）</label>
        <div className="flex items-center gap-2">
          <input
            id={titleInputId}
            type="text"
            value={memoTitle}
            onChange={(event) => setMemoTitle(event.target.value)}
            disabled={saving || generating}
            readOnly={!ready}
            maxLength={MEMO_TITLE_MAX}
            aria-label="标题（可选）"
            placeholder="标题（可选）"
            className="field min-w-0 flex-1"
          />
          <button
            type="button"
            className="btn btn-secondary btn-sm min-h-11 shrink-0"
            title="根据随记正文提取标题"
            disabled={saving || generating || !ready}
            onClick={requestTitle}
          >
            <SparklesIcon size={15} className={generating ? "animate-pulse" : undefined} />
            {generating ? "提取中…" : "AI 提取"}
          </button>
        </div>
      </div>
      <div className="mt-4">
        <label htmlFor={bodyInputId} className="form-label">正文</label>
        <MarkdownEditor
          id={bodyInputId}
          textareaRef={(node) => {
            textareaRef.current = node;
            if (fieldRef) fieldRef.current = node;
          }}
          value={body}
          onChange={setBody}
          disabled={saving}
          readOnly={!ready || generating}
          rows={4}
          maxLength={5000}
          ariaLabel={inputLabel}
          ariaDescribedBy={`${hintId} ${draftHintId}`}
          placeholder={placeholder}
          textareaClassName="field memo-capture-field"
          resetPreviewKey={active}
          onPreviewChange={setPreviewing}
        />
      </div>
      {sourceUrl && <p className="memo-capture-source"><ArrowUpRightIcon size={14} />来源：{siteDomain(sourceUrl)}</p>}
      <MemoTagPicker
        tags={tags}
        suggestions={tagSuggestions}
        onChange={setTags}
        onTagCreated={onTagCreated}
        disabled={saving || generating || !ready}
        draftHintId={draftHintId}
        storageStatus={storageStatus}
        open={tagPickerOpen}
        onOpenChange={setTagPickerOpen}
      />

      <div className="memo-capture-footer">
        <p id={hintId} className="memo-capture-hint">
          <kbd>Enter</kbd> 换行 <span aria-hidden>·</span> 点击按钮保存
        </p>
        <button type="button" className="btn btn-primary btn-sm" disabled={saving || generating || !body.trim()} onClick={() => void submit()}>
          {saving ? "本机保存中…" : submitLabel}
        </button>
      </div>
      {confirmTitle && (
        <Confirm
          title="覆盖当前标题"
          danger={false}
          confirmLabel="覆盖"
          message="提取成功后，AI 生成的标题会替换当前标题。"
          onCancel={() => setConfirmTitle(false)}
          onConfirm={() => {
            setConfirmTitle(false);
            void extractTitle();
          }}
        />
      )}
    </section>
  );
}
