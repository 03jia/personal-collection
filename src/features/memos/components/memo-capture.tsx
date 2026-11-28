"use client";

import { useEffect, useRef, useState } from "react";
import { createMemoAction } from "@/features/memos/actions";
import { extractFirstUrl } from "@/features/memos/parse";
import type { Memo } from "@/server/db/memos";
import { notifyFailure } from "@/lib/action-feedback";
import { siteDomain } from "@/lib/validation";
import { MemoTagPicker, type MemoTagSuggestion } from "./memo-tag-picker";

export function MemoCapture({
  onSaved,
  tagSuggestions = [],
  onTagCreated,
}: {
  onSaved: (memo: Memo) => void;
  tagSuggestions?: MemoTagSuggestion[];
  onTagCreated?: (tag: string) => void;
}) {
  const [body, setBody] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const submittingRef = useRef(false);

  useEffect(() => {
    if (!saving) textareaRef.current?.focus();
  }, [saving]);

  async function submit() {
    if (submittingRef.current || !body.trim()) return;
    submittingRef.current = true;
    setSaving(true);
    try {
      const result = await createMemoAction({ body, tags });
      if (!result.ok) {
        notifyFailure(result);
        return;
      }
      onSaved(result.memo);
      setBody("");
      setTags([]);
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  }

  const sourceUrl = extractFirstUrl(body);

  return (
    <section className="memo-capture" aria-labelledby="memo-capture-title">
      <div className="flex items-center justify-between gap-4">
        <h2 id="memo-capture-title" className="text-[13px] font-medium">快速记录</h2>
        {saving && <span className="text-[12px] text-muted">保存中…</span>}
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
        disabled={saving}
        rows={3}
        maxLength={5000}
        aria-label="快速记录随记"
        placeholder="想到什么，先记下来…"
        className="memo-capture-field"
      />
      <MemoTagPicker
        tags={tags}
        suggestions={tagSuggestions}
        onChange={setTags}
        onTagCreated={onTagCreated}
        disabled={saving}
      />
      <div className="memo-capture-footer">
        <p className="memo-capture-hint">
          {sourceUrl ? `来源：${siteDomain(sourceUrl)}` : "Enter 保存 · Shift+Enter 换行"}
        </p>
        <button type="button" className="btn btn-primary btn-sm" disabled={saving || !body.trim()} onClick={() => void submit()}>
          {saving ? "保存中…" : "记下"}
        </button>
      </div>
    </section>
  );
}
