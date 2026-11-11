"use client";

import { useEffect, useId } from "react";
import { Modal } from "@/components/modal";

export function Confirm({
  title,
  message,
  onCancel,
  onConfirm,
}: {
  title: string;
  message: string;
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
            className="btn btn-danger"
          >
            删除
          </button>
        </div>
      </div>
    </Modal>
  );
}
