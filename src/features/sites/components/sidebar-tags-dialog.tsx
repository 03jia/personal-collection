"use client";

import { useEffect } from "react";
import { CloseIcon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { cn } from "@/lib/utils";

export function SidebarTagsDialog({
  tags,
  active,
  onSelect,
  onClose,
}: {
  tags: { name: string; count: number }[];
  active: string | null;
  onSelect: (name: string | null) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <Modal labelledBy="sidebar-tags-title" className="modal-backdrop">
      <div className="modal-panel sheet-in max-w-[30rem]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="sidebar-tags-title" className="modal-title">
              全部标签
            </h2>
            <p className="modal-hint">共 {tags.length} 个标签，点击即可筛选。</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="icon-button -mr-1 -mt-1"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <div className="scroll-area mt-5 flex max-h-[60vh] flex-wrap gap-1.5 overflow-y-auto">
          {active && (
            <button
              type="button"
              onClick={() => {
                onSelect(null);
                onClose();
              }}
              className="chip"
            >
              清除筛选
            </button>
          )}
          {tags.map((item) => (
            <button
              key={item.name}
              type="button"
              onClick={() => {
                onSelect(active === item.name ? null : item.name);
                onClose();
              }}
              className={cn("chip max-w-full", active === item.name && "chip-active")}
            >
              <span className="truncate">{item.name}</span>
              <span className="font-mono text-[10px] tabular-nums opacity-55">
                {item.count}
              </span>
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}
