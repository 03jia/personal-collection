"use client";

import {
  ChevronIcon,
  FolderIcon,
  InboxIcon,
  LogoutIcon,
  RefreshIcon,
  TrashIcon,
  WarningIcon,
} from "@/components/icons";
import { UNFILED } from "@/features/collection/folders";
import { loginHref } from "@/lib/action-feedback";
import { cn } from "@/lib/utils";
import type { Folder } from "@/server/db/bookmarks";
import { FolderPicker } from "./folder-picker";

export function CollectionMasthead({
  title,
  count,
  unit,
  note,
}: {
  label: string;
  title: React.ReactNode;
  description: string;
  count: React.ReactNode;
  unit: string;
  note?: string | null;
}) {
  return (
    <section className="masthead">
      <div>
        <h1 className="page-title">{title}</h1>
      </div>

      <div className="stat-block">
        <span className="stat-number">{count}</span>
        <span className="stat-unit">
          {unit}
          {note && (
            <>
              <br />
              {note}
            </>
          )}
        </span>
      </div>
    </section>
  );
}

export function FolderBand({
  title,
  folders,
  unfiledCount = 0,
  onSelect,
  children,
}: {
  title?: string;
  folders: Folder[];
  unfiledCount?: number;
  onSelect: (id: string) => void;
  children?: React.ReactNode;
}) {
  return (
    <div className="folder-band">
      {title && (
        <div className="folder-band-head">
          <h2 className="section-label">{title}</h2>
          <span className="folder-band-count">
            {folders.length + (unfiledCount > 0 ? 1 : 0)}
          </span>
        </div>
      )}
      <div className="folder-grid stagger">
        {folders.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect(item.id)}
            className="folder-tile group"
          >
            <span className="folder-plate">
              <FolderIcon size={17} />
            </span>
            <span className="min-w-0">
              <span className="folder-name">{item.name}</span>
              <span className="folder-meta mt-1">
                <span className="folder-count">{item.count} 条</span>
              </span>
            </span>
            <span className="folder-arrow">
              <ChevronIcon size={13} />
            </span>
          </button>
        ))}
        {unfiledCount > 0 && (
          <button
            type="button"
            onClick={() => onSelect(UNFILED)}
            className="folder-tile group is-unfiled"
          >
            <span className="folder-plate">
              <InboxIcon size={17} />
            </span>
            <span className="min-w-0">
              <span className="folder-name">未分类</span>
              <span className="folder-meta mt-1">
                <span className="folder-count">{unfiledCount} 条</span>
              </span>
            </span>
            <span className="folder-arrow">
              <ChevronIcon size={13} />
            </span>
          </button>
        )}
        {children}
      </div>
    </div>
  );
}

export function SelectionBar({
  selected,
  allSelected,
  onToggleAll,
  folders,
  moving,
  onMove,
  onDelete,
  selectAllLabel,
  total,
  selectingAll = false,
  onSelectAllResults,
}: {
  selected: Set<string>;
  allSelected: boolean;
  onToggleAll: () => void;
  folders: Folder[];
  moving: boolean;
  onMove: (folderId: string | null) => void;
  onDelete: () => void;
  selectAllLabel: string;
  total?: number;
  selectingAll?: boolean;
  onSelectAllResults?: () => void;
}) {
  return (
    <div className="selection-bar fade-in">
      <label className="flex cursor-pointer items-center gap-2 text-[13px] text-muted">
        <input
          type="checkbox"
          checked={allSelected}
          onChange={onToggleAll}
          className="size-4 accent-[var(--ink)]"
        />
        {selectAllLabel}
      </label>
      {onSelectAllResults && total !== undefined && total > selected.size && (
        <button
          type="button"
          onClick={onSelectAllResults}
          disabled={selectingAll}
          className="text-[11.5px] text-muted underline decoration-border underline-offset-4 hover:text-ink disabled:opacity-50"
        >
          {selectingAll ? "选择中…" : `选择全部 ${total} 条结果`}
        </button>
      )}
      <span className="font-mono text-[12px] tabular-nums text-muted">
        已选 {selected.size} 条
      </span>
      {selected.size > 0 && (
        <div className="ml-auto w-[12rem]">
          <FolderPicker
            folders={folders}
            onChange={onMove}
            disabled={moving}
            placeholder={moving ? "移动中…" : "移动到…"}
            ariaLabel="移动到文件夹"
            triggerClassName="h-7 text-[11.5px]"
          />
        </div>
      )}
      <button
        type="button"
        disabled={selected.size === 0}
        onClick={onDelete}
        className={cn("btn btn-sm btn-danger", selected.size === 0 && "opacity-40")}
      >
        <TrashIcon size={13} />
        删除
      </button>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  actions,
  className,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: {
    label: string;
    icon: React.ReactNode;
    onClick: () => void;
    variant?: "primary" | "secondary";
  };
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("empty-state enter enter-2", className ?? "mt-10")}>
      <span className="empty-plate">{icon}</span>
      <p className="mt-5 text-[17px] font-medium tracking-[-0.01em]">{title}</p>
      <p className="mt-2 max-w-[24rem] text-[13.5px] leading-relaxed text-muted">
        {description}
      </p>
      {actions && (
        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
          {actions}
        </div>
      )}
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className={cn("btn mt-6", action.variant === "secondary" ? "btn-secondary" : "btn-primary")}
        >
          {action.icon}
          {action.label}
        </button>
      )}
    </div>
  );
}

export function CollectionLoadError({
  message,
  code,
  onRetry,
  className,
}: {
  message: string;
  code: string | null;
  onRetry: () => void;
  className?: string;
}) {
  const needsLogin = code === "UNAUTHENTICATED";

  return (
    <div role="alert">
      <EmptyState
        className={className ?? "mt-10"}
        icon={<WarningIcon size={22} />}
        title="加载失败"
        description={message}
        action={{
          label: needsLogin ? "重新登录" : "重试",
          icon: needsLogin ? <LogoutIcon size={14} /> : <RefreshIcon size={14} />,
          onClick: needsLogin ? () => window.location.assign(loginHref()) : onRetry,
          variant: "secondary",
        }}
      />
    </div>
  );
}
