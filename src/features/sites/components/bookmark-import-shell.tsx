import type { ReactNode } from "react";
import { CloseIcon } from "@/components/icons";
import { Modal } from "@/components/modal";

type Props = {
  titleId: string;
  closeDisabled: boolean;
  onClose: () => void;
  onEscape?: () => void;
  children: ReactNode;
};

export function BookmarkImportShell({
  titleId,
  closeDisabled,
  onClose,
  onEscape,
  children,
}: Props) {
  return (
    <Modal labelledBy={titleId} className="modal-backdrop" onEscape={onEscape}>
      <div
        className="modal-panel modal-panel--structured sheet-in max-w-[33rem]"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-header flex items-start justify-between gap-4">
          <div>
            <h2 id={titleId} className="modal-title">
              导入浏览器书签
            </h2>
            <p className="modal-hint">
              导入浏览器导出的 HTML / JSON 书签文件，保留文件夹层级。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={closeDisabled}
            aria-label="关闭"
            className="icon-button -mr-1 -mt-1 shrink-0 disabled:opacity-50"
          >
            <CloseIcon size={17} />
          </button>
        </div>

        {children}
      </div>
    </Modal>
  );
}
