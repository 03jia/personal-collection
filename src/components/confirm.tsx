"use client";

import { useEffect, useId } from "react";
import { Modal } from "@/components/modal";

export function Confirm({
  title,
  message,
  confirmLabel = "删除",
  danger = true,
  onCancel,
  onConfirm,
}: {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const titleId = useId();

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onCancel();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <Modal
      labelledBy={titleId}
      className="modal-backdrop"
    >
      <div className="modal-panel sheet-in max-w-[23rem]">
        <h3 id={titleId} className="modal-title">
          {title}
        </h3>
        <p className="modal-hint">{message}</p>
        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="btn btn-secondary"
          >
            取消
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
