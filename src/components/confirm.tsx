"use client";

import { useId } from "react";
import { Modal } from "@/components/modal";

export function Confirm({
  title,
  message,
  cancelLabel = "取消",
  confirmLabel = "删除",
  danger = true,
  onCancel,
  onConfirm,
}: {
  title: string;
  message: string;
  cancelLabel?: string;
  confirmLabel?: string;
  danger?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const titleId = useId();

  return (
    <Modal labelledBy={titleId} className="modal-backdrop" dismissOnBackdrop={false} onEscape={onCancel}>
      <div className="modal-panel sheet-in max-w-[23rem]">
        <h3 id={titleId} className="modal-title">
          {title}
        </h3>
        <p className="modal-hint">{message}</p>
        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            data-autofocus
            className="btn btn-secondary"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={danger ? "btn btn-danger" : "btn btn-primary"}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
