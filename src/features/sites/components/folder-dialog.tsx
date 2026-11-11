"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CloseIcon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { cn } from "@/lib/utils";

type Result = { ok: true } | { ok: false; message: string };

export function FolderDialog({
  mode,
  initialName = "",
  hint,
  onCancel,
  onSubmit,
}: {
  mode: "create" | "rename";
  initialName?: string;
  hint?: string;
  onCancel: () => void;
  onSubmit: (name: string) => Promise<Result>;
}) {
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const submittingRef = useRef(false);
  const [name, setName] = useState(initialName);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    input.select();
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !submittingRef.current) onCancel();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  async function submit() {
    if (submittingRef.current) return;
    const value = name.trim();
    if (!value) {
      setError("请输入文件夹名称");
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const result = await onSubmit(value);
      if (!result.ok) setError(result.message);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <Modal
      labelledBy={titleId}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-ink/25 px-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-[23rem] rounded-card border border-border bg-surface p-5 shadow-float">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id={titleId} className="text-[15px] font-semibold tracking-[-0.01em]">
              {mode === "create" ? "新建文件夹" : "重命名文件夹"}
            </h2>
            {hint && <p className="mt-1 text-[11.5px] leading-relaxed text-muted">{hint}</p>}
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            aria-label="关闭"
            className="grid size-7 shrink-0 place-items-center rounded-[6px] text-muted transition-colors hover:bg-subtle hover:text-ink disabled:opacity-50"
          >
            <CloseIcon size={12} />
          </button>
        </div>

        <label htmlFor="folder-name" className="mt-4 mb-1.5 block text-[11.5px] font-medium text-muted">
          文件夹名称
        </label>
        <input
          ref={inputRef}
          id="folder-name"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            if (error) setError(null);
          }}
          disabled={submitting}
          maxLength={24}
          aria-invalid={Boolean(error)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void submit();
            }
          }}
          className={cn(
            "w-full rounded-control border bg-bg px-3 py-2 text-[13px] outline-none transition-colors placeholder:text-muted/55",
            error ? "border-accent/60" : "border-border focus:border-ink/30",
          )}
        />
        <div className="mt-1.5 flex items-center justify-between gap-3">
          <p className={cn("text-[11px]", error ? "text-accent" : "text-muted")}>
            {error ?? "1–24 个字符，同级不可重名"}
          </p>
          <span className="shrink-0 font-mono text-[10px] text-muted/70">{name.length}/24</span>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="h-8 rounded-control border border-border px-3 text-[12.5px] text-muted transition-colors hover:text-ink disabled:opacity-50"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={submitting}
            className="h-8 rounded-control bg-ink px-3.5 text-[12.5px] font-medium text-bg transition-opacity disabled:opacity-60"
          >
            {submitting ? "保存中" : mode === "create" ? "创建" : "保存"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
