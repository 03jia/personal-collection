"use client";

import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import {
  CheckIcon,
  ChevronIcon,
  CloseIcon,
  FolderIcon,
  InboxIcon,
  SearchIcon,
} from "@/components/icons";
import { Modal } from "@/components/modal";
import {
  folderPathLabel,
  folderPathOf,
  folderRowsInTreeOrder,
  groupByParent,
} from "@/features/collection/folders";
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
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());

  const childrenByParent = useMemo(() => groupByParent(folders), [folders]);
  const rows = useMemo(() => folderRowsInTreeOrder(folders), [folders]);
  const trimmedQuery = keyword.trim().toLowerCase();
  const isSearching = trimmedQuery.length > 0;
  const filtered = useMemo(() => {
    if (!isSearching) return rows;
    return rows.filter(
      (row) => row.name.toLowerCase().includes(trimmedQuery) || row.path.toLowerCase().includes(trimmedQuery),
    );
  }, [isSearching, rows, trimmedQuery]);
  const selected = value !== undefined;
  const currentPath = selected ? (value ? folderPathLabel(folders, value) : rootLabel) : null;

  function openDialog() {
    const next = new Set<string>();
    if (value) {
      for (const ancestor of folderPathOf(folders, value).slice(0, -1)) {
        next.add(ancestor.id);
      }
    }
    setExpandedIds(next);
    setOpen(true);
  }

  function close() {
    setOpen(false);
    setKeyword("");
  }

  function select(id: string | null) {
    onChange(id);
    close();
  }

  function toggleExpand(id: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function renderTreeNodes(parentId: string | null, depth: number): ReactNode {
    const list = childrenByParent.get(parentId) ?? [];
    return list.map((node) => {
      const childList = childrenByParent.get(node.id) ?? [];
      const hasChildren = childList.length > 0;
      const isExpanded = expandedIds.has(node.id);
      const isSelected = selected && value === node.id;

      return (
        <div key={node.id}>
          <div
            style={{ paddingLeft: 4 + Math.min(depth, 6) * 16 }}
            className={cn(
              "flex items-center gap-1 rounded-xl pr-2 transition-colors hover:bg-subtle/60",
              isSelected && "bg-subtle",
            )}
          >
            {hasChildren ? (
              <button
                type="button"
                onClick={() => toggleExpand(node.id)}
                aria-expanded={isExpanded}
                aria-label={isExpanded ? `收起 ${node.name}` : `展开 ${node.name}`}
                className="grid size-6 shrink-0 place-items-center rounded-md text-muted transition-colors hover:bg-subtle hover:text-ink"
              >
                <ChevronIcon
                  size={12}
                  className={cn("transition-transform", isExpanded && "rotate-90")}
                />
              </button>
            ) : (
              <span className="size-6 shrink-0" aria-hidden />
            )}
            <button
              type="button"
              onClick={() => select(node.id)}
              className="flex min-w-0 flex-1 items-center gap-2.5 py-2 pr-1 text-left"
            >
              <FolderIcon size={15} className="shrink-0 text-muted" />
              <span className="min-w-0 flex-1 truncate text-[14px]">{node.name}</span>
              {isSelected && <CheckIcon size={14} className="shrink-0 text-muted" />}
            </button>
          </div>
          {hasChildren && isExpanded && renderTreeNodes(node.id, depth + 1)}
        </div>
      );
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={openDialog}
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
          onEscape={close}
          initialFocus={searchRef}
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
                {!isSearching && (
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

                {isSearching
                  ? filtered.map((row) => (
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
                    ))
                  : renderTreeNodes(null, 0)}

                {isSearching && filtered.length === 0 && (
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
