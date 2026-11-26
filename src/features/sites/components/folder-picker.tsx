"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  CheckIcon,
  ChevronIcon,
  CloseIcon,
  FolderIcon,
  InboxIcon,
  SearchIcon,
} from "@/components/icons";
import { Modal } from "@/components/modal";
import { folderPathLabel, folderRowsInTreeOrder } from "@/features/collection/folders";
import { cn } from "@/lib/utils";
import type { Folder } from "@/server/db/bookmarks";

export function FolderPicker({
  folders,
  value,
  onChange,
  disabled = false,
  placeholder,
  triggerClassName,
  ariaLabel = "选择文件夹",
  rootLabel = "未分类",
}: {
  folders: Folder[];
  value?: string | null;
  onChange: (id: string | null) => void;
  disabled?: boolean;
  placeholder?: string;
  triggerClassName?: string;
  ariaLabel?: string;
  rootLabel?: string;
}) {
  const titleId = useId();
  const searchRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [keyword, setKeyword] = useState("");

  const rows = useMemo(() => folderRowsInTreeOrder(folders), [folders]);
  const filtered = useMemo(() => {
    const query = keyword.trim().toLowerCase();
    if (!query) return rows;
    return rows.filter(
      (row) => row.name.toLowerCase().includes(query) || row.path.toLowerCase().includes(query),
    );
  }, [keyword, rows]);
  const selected = value !== undefined;
  const currentPath = selected ? (value ? folderPathLabel(folders, value) : rootLabel) : null;

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.stopImmediatePropagation();
      setOpen(false);
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open]);

  function close() {
    setOpen(false);
    setKeyword("");
  }

  function select(id: string | null) {
    onChange(id);
    close();
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        className={cn(
          "field flex items-center gap-2.5 px-3 text-left",
          triggerClassName,
        )}
      >
        <FolderIcon size={15} className="shrink-0 text-muted" />
        <span className={cn("min-w-0 flex-1 truncate", !currentPath && "text-muted")}>
          {selected ? currentPath : (placeholder ?? "选择文件夹")}
        </span>
        <ChevronIcon size={12} className="shrink-0 rotate-90 text-muted" />
      </button>

      {open && (
        <Modal
          labelledBy={titleId}
          className="modal-backdrop z-[80]"
        >
          <div
            className="flex h-full w-full items-end justify-center sm:items-center"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) close();
            }}
          >
            <div className="sheet-in flex max-h-[86vh] w-full max-w-[30rem] flex-col rounded-t-[22px] border border-border bg-surface shadow-float sm:rounded-[22px]">
              <div className="flex items-start justify-between gap-4 px-6 pt-6">
                <div>
                  <h2 id={titleId} className="modal-title">
                    选择文件夹
                  </h2>
                  <p className="modal-hint">按名称或完整路径搜索。</p>
                </div>
                <button
                  type="button"
                  onClick={close}
                  aria-label="关闭"
                  className="icon-button -mr-1 -mt-1"
                >
                  <CloseIcon size={16} />
                </button>
              </div>

              <div className="search-shell mx-6 mt-4">
                <SearchIcon
                  size={15}
                />
                <input
                  ref={searchRef}
                  value={keyword}
                  onChange={(event) => setKeyword(event.target.value)}
                  placeholder="搜索文件夹"
                  aria-label="搜索文件夹"
                  className="field"
                />
              </div>

              <div className="scroll-area mt-3 min-h-0 flex-1 overflow-y-auto px-3 pb-4">
                {!keyword.trim() && (
                  <button
                    type="button"
                    onClick={() => select(null)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-subtle/60",
                      selected && value === null && "bg-subtle",
                    )}
                  >
                    <InboxIcon size={15} className="shrink-0 text-muted" />
                    <span className="min-w-0 flex-1 truncate text-[14px]">{rootLabel}</span>
                    {selected && value === null && (
                      <CheckIcon size={14} className="shrink-0 text-muted" />
                    )}
                  </button>
                )}

                {filtered.map((row) => (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => select(row.id)}
                    className={cn(
                      "flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-subtle/60",
                      selected && value === row.id && "bg-subtle",
                    )}
                  >
                    <FolderIcon size={15} className="mt-0.5 shrink-0 text-muted" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px]">{row.name}</span>
                      {row.depth > 0 && (
                        <span className="mt-0.5 block truncate font-mono text-[11px] text-muted">
                          {row.path}
                        </span>
                      )}
                    </span>
                    {selected && value === row.id && (
                      <CheckIcon size={14} className="mt-0.5 shrink-0 text-muted" />
                    )}
                  </button>
                ))}

                {filtered.length === 0 && (
                  <p className="px-3 py-10 text-center text-[13px] text-muted">没有匹配的文件夹</p>
                )}
              </div>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
