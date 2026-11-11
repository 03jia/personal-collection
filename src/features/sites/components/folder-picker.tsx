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
import { cn } from "@/lib/utils";
import type { Folder } from "@/server/db/bookmarks";
import { folderPathLabel, folderRowsInTreeOrder } from "./folder-rail";

export function FolderPicker({
  folders,
  value,
  onChange,
  disabled = false,
  placeholder,
  triggerClassName,
  ariaLabel = "选择文件夹",
}: {
  folders: Folder[];
  value?: string | null;
  onChange: (id: string | null) => void;
  disabled?: boolean;
  placeholder?: string;
  triggerClassName?: string;
  ariaLabel?: string;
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
  const currentPath = selected ? folderPathLabel(folders, value) : null;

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
          "flex h-9 w-full min-w-0 items-center gap-2 rounded-control border border-border bg-bg px-2.5 text-left text-[12.5px] outline-none transition-colors hover:border-ink/30 focus-visible:border-ink/30 disabled:opacity-50",
          triggerClassName,
        )}
      >
        <FolderIcon size={12} className="shrink-0 text-muted" />
        <span className={cn("min-w-0 flex-1 truncate", !currentPath && "text-muted")}>
          {selected ? currentPath : (placeholder ?? "选择文件夹")}
        </span>
        <ChevronIcon size={10} className="shrink-0 rotate-90 text-muted" />
      </button>

      {open && (
        <Modal
          labelledBy={titleId}
          className="fixed inset-0 z-[80] flex items-end justify-center bg-ink/25 backdrop-blur-[2px] sm:items-center sm:px-4"
        >
          <div
            className="flex h-full w-full items-end justify-center sm:items-center"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) close();
            }}
          >
            <div className="flex max-h-[82vh] w-full max-w-[26rem] flex-col rounded-t-card border border-border bg-surface shadow-float sm:rounded-card">
              <div className="flex items-start justify-between gap-4 px-4 pt-4">
                <div>
                  <h2 id={titleId} className="text-[15px] font-semibold tracking-[-0.01em]">
                    选择文件夹
                  </h2>
                  <p className="mt-1 text-[11.5px] text-muted">按名称或完整路径搜索。</p>
                </div>
                <button
                  type="button"
                  onClick={close}
                  aria-label="关闭"
                  className="grid size-7 shrink-0 place-items-center rounded-[6px] text-muted transition-colors hover:bg-subtle hover:text-ink"
                >
                  <CloseIcon size={12} />
                </button>
              </div>

              <div className="relative mx-4 mt-3">
                <SearchIcon
                  size={12}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted"
                />
                <input
                  ref={searchRef}
                  value={keyword}
                  onChange={(event) => setKeyword(event.target.value)}
                  placeholder="搜索文件夹"
                  aria-label="搜索文件夹"
                  className="h-8 w-full rounded-control border border-border bg-bg pl-7 pr-2.5 text-[12.5px] outline-none transition-colors placeholder:text-muted/55 focus:border-ink/30"
                />
              </div>

              <div className="mt-2 min-h-0 flex-1 overflow-y-auto px-2 pb-3">
                {!keyword.trim() && (
                  <button
                    type="button"
                    onClick={() => select(null)}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-[6px] px-2 py-2 text-left transition-colors hover:bg-subtle/60",
                      selected && value === null && "bg-subtle",
                    )}
                  >
                    <InboxIcon size={12} className="shrink-0 text-muted" />
                    <span className="min-w-0 flex-1 truncate text-[12.5px]">未归档</span>
                    {selected && value === null && (
                      <CheckIcon size={11} className="shrink-0 text-muted" />
                    )}
                  </button>
                )}

                {filtered.map((row) => (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => select(row.id)}
                    className={cn(
                      "flex w-full items-start gap-2 rounded-[6px] px-2 py-2 text-left transition-colors hover:bg-subtle/60",
                      selected && value === row.id && "bg-subtle",
                    )}
                  >
                    <FolderIcon size={12} className="mt-0.5 shrink-0 text-muted" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px]">{row.name}</span>
                      {row.depth > 0 && (
                        <span className="mt-0.5 block truncate font-mono text-[10.5px] text-muted">
                          {row.path}
                        </span>
                      )}
                    </span>
                    {selected && value === row.id && (
                      <CheckIcon size={11} className="mt-0.5 shrink-0 text-muted" />
                    )}
                  </button>
                ))}

                {filtered.length === 0 && (
                  <p className="px-2 py-8 text-center text-[12px] text-muted">没有匹配的文件夹</p>
                )}
              </div>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
