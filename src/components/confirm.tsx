"use client";

import { useId } from "react";
import { Modal } from "@/components/modal";

export function Confirm({
  title,
  message,
  cancelLabel = "取消",
  confirmLabel = "删除",
  danger = true,
  busy = false,
  onCancel,
  onConfirm,
}: {
  title: string;
  message: string;
  cancelLabel?: string;
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const titleId = useId();

  return (
    <Modal
      labelledBy={titleId}
      className="modal-backdrop modal-backdrop--center"
      dismissOnBackdrop={false}
      onEscape={busy ? undefined : onCancel}
    >
      <div className="modal-panel modal-panel--confirm sheet-in max-w-[23rem]">
        <h3 id={titleId} className="modal-title">
          {title}
        </h3>
        <p className="modal-hint">{message}</p>
        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            data-autofocus
            className="btn btn-secondary"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={danger ? "btn btn-danger" : "btn btn-primary"}
          >
            {busy ? "处理中…" : confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
