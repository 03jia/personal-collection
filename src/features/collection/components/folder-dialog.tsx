"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { Confirm } from "@/components/confirm";
import { CloseIcon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { cn } from "@/lib/utils";
import { actionFailure } from "@/lib/action-failure";

type Result = { ok: true } | { ok: false; message: string };

export function FolderDialog({
  mode,
  initialName = "",
  hint,
  parentPicker,
  onCancel,
  onSubmit,
}: {
  mode: "create" | "rename";
  initialName?: string;
  hint?: string;
  /** 新建时可选的上级文件夹选择器，由调用方渲染。 */
  parentPicker?: ReactNode;
  onCancel: () => void;
  onSubmit: (name: string) => Promise<Result>;
}) {
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const submittingRef = useRef(false);
  const [name, setName] = useState(initialName);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const isDirty = name !== initialName;

  function requestClose() {
    if (submittingRef.current) return;
    if (isDirty) {
      setConfirmDiscard(true);
      return;
    }
    onCancel();
  }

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
      const result = await onSubmit(value).catch(actionFailure);
      if (!result.ok) setError(result.message);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <Modal
      labelledBy={titleId}
      initialFocus={inputRef}
      className="modal-backdrop"
      dismissOnBackdrop={!submitting}
      onEscape={submitting ? undefined : requestClose}
      onBackdropClick={submitting ? undefined : requestClose}
    >
      <div className="modal-panel modal-panel--structured sheet-in max-w-[25rem]">
        <div className="modal-header flex items-start justify-between gap-4">
          <div>
            <h2 id={titleId} className="modal-title">
              {mode === "create" ? "新建文件夹" : "重命名文件夹"}
            </h2>
            {hint && <p className="modal-hint">{hint}</p>}
          </div>
          <button
            type="button"
            onClick={requestClose}
            disabled={submitting}
            aria-label="关闭"
            className="icon-button -mr-1 -mt-1 shrink-0"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <div className="modal-body">
          {mode === "create" && parentPicker && (
            <div className="mb-4">
              <span className="form-label mb-0">上级文件夹</span>
              <div className="mt-2">{parentPicker}</div>
            </div>
          )}

          <label htmlFor="folder-name" className="form-label">
            文件夹名称
          </label>
          <input
            ref={inputRef}
            onFocus={event => { if (event.currentTarget.value === initialName) event.currentTarget.select(); }}
            id="folder-name"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (error) setError(null);
            }}
            disabled={submitting}
            maxLength={24}
            aria-invalid={Boolean(error)}
            aria-describedby={`${titleId}-hint`}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || event.keyCode === 229) return;
              if (event.key === "Enter") {
                event.preventDefault();
                void submit();
              }
            }}
            className={cn(
              "field",
              error && "border-accent/70",
            )}
          />
          <div className="mt-2 flex items-center justify-between gap-3">
            <p id={`${titleId}-hint`} role={error ? "alert" : undefined} className={cn("text-[12px]", error ? "text-accent" : "text-muted")}>
              {error ?? "1–24 个字符，同级不可重名"}
            </p>
            <span className="shrink-0 font-mono text-[11px] text-muted">{name.length}/24</span>
          </div>
        </div>

        <div className="modal-footer">
          <button
            type="button"
            onClick={requestClose}
            disabled={submitting}
            className="btn btn-secondary"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={submitting}
            className="btn btn-primary"
          >
            {submitting ? "保存中" : mode === "create" ? "创建" : "保存"}
          </button>
        </div>
      </div>

      {confirmDiscard && (
        <Confirm
          title="放弃未保存的修改？"
          message="关闭后，当前尚未保存的更改将会丢失。"
          cancelLabel="继续编辑"
          confirmLabel="放弃"
          danger
          onCancel={() => setConfirmDiscard(false)}
          onConfirm={() => {
            setConfirmDiscard(false);
            onCancel();
          }}
        />
      )}
    </Modal>
  );
}
