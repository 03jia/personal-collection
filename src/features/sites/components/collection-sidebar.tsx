"use client";

import Link, { useLinkStatus } from "next/link";
import { ArchiveIcon, InboxIcon, LogoutIcon, PlusIcon, UploadIcon } from "@/components/icons";
import { logoutAction } from "@/features/auth/actions";
import { cn } from "@/lib/utils";
import { collectionKindMeta, collectionKinds, type CollectionKind } from "@/lib/kinds";
import type { Folder } from "@/server/db/bookmarks";
import { FolderRail, UNFILED } from "./folder-rail";

const CHIP =
  "inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] transition-colors";

export type SidebarProps = {
  kind: CollectionKind;
  email: string;
  folders: Folder[];
  tags: { name: string; count: number }[];
  folder: string | null;
  showArchived: boolean;
  tag: string | null;
  stats: { total: number; thisWeek: number };
  unfiledCount: number;
  archivedCount: number;
  onCreate: () => void;
  onImport?: () => void;
  onFolder: (id: string | null) => void;
  onArchived: () => void;
  onTag: (name: string | null) => void;
  actionLabel?: string;
  onNavigate?: () => void;
};

export function CollectionSidebar(props: SidebarProps) {
  const {
    kind,
    email,
    folders,
    tags,
    folder,
    showArchived,
    tag,
    stats,
    unfiledCount,
    archivedCount,
  } = props;

  function selectFolder(id: string | null) {
    props.onFolder(id);
    props.onNavigate?.();
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2.5 px-2">
        <span className="grid size-7 place-items-center rounded-[7px] bg-ink text-[13px] font-semibold text-bg">
          收
        </span>
        <span className="text-[13px] font-medium tracking-wide">收藏夹</span>
      </div>

      <button
        type="button"
        onClick={() => {
          props.onCreate();
          props.onNavigate?.();
        }}
        className="mt-6 flex h-10 items-center justify-center gap-1.5 rounded-control bg-ink text-[13px] font-medium text-bg transition-transform duration-150 hover:-translate-y-px active:translate-y-0 md:h-9"
      >
        <PlusIcon size={13} />
        {props.actionLabel ?? "新增收藏"}
      </button>

      {props.onImport && (
        <button
          type="button"
          onClick={() => {
            props.onImport?.();
            props.onNavigate?.();
          }}
          className="mt-1.5 flex h-9 items-center justify-center gap-1.5 rounded-control border border-border bg-surface text-[12px] text-muted transition-colors hover:border-ink/25 hover:text-ink"
        >
          <UploadIcon size={12} />
          导入书签
        </button>
      )}

      <nav aria-label="收藏分类" className="mt-6 space-y-0.5">
        {collectionKinds.map((item) => (
          <Link
            key={item}
            href={collectionKindMeta[item].route}
            onClick={() => props.onNavigate?.()}
            prefetch
            className={cn(
              "flex h-9 w-full items-center gap-2 rounded-[6px] px-2 text-left text-[12.5px] transition-colors md:h-8",
              item === kind
                ? "bg-ink font-medium text-bg"
                : "text-muted hover:bg-subtle/60 hover:text-ink",
            )}
          >
            <span className={item === kind ? "opacity-80" : "opacity-60"}>
              {item === "site" ? <InboxIcon size={13} /> : <SkillGlyph />}
            </span>
            <span className="flex-1 truncate">{collectionKindMeta[item].label}</span>
            <LinkPending />
          </Link>
        ))}
      </nav>

      <div className="mt-5 border-t border-border pt-4">
        <div className="px-2 font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
          {collectionKindMeta[kind].label}
        </div>
      </div>

      <nav className="mt-2 space-y-0.5">
        <RailButton
          active={!folder && !showArchived}
          onClick={() => selectFolder(null)}
          icon={<InboxIcon size={13} />}
          label="全部收藏"
          count={stats.total}
        />
        <RailButton
          active={folder === UNFILED && !showArchived}
          onClick={() => selectFolder(UNFILED)}
          icon={<InboxIcon size={13} />}
          label="未归档"
          count={unfiledCount}
        />
        <RailButton
          active={showArchived}
          onClick={() => {
            props.onArchived();
            props.onNavigate?.();
          }}
          icon={<ArchiveIcon size={13} />}
          label="归档"
          count={archivedCount}
        />
      </nav>

      <div className="mt-6 px-2 font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
        文件夹
      </div>
      <div className="rail-scroll mt-2 min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
        <FolderRail
          kind={kind}
          folders={folders}
          selected={folder}
          onSelect={(id) => {
            selectFolder(id);
          }}
        />
      </div>

      {tags.length > 0 && (
        <div className="mt-4 border-t border-border pt-4">
          <div className="px-2 font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
            标签
          </div>
          <div className="mt-2 flex flex-wrap gap-1 px-1">
            {tags.slice(0, 10).map((item) => (
              <button
                key={item.name}
                type="button"
                onClick={() => {
                  props.onTag(tag === item.name ? null : item.name);
                  props.onNavigate?.();
                }}
                className={cn(
                  CHIP,
                  tag === item.name
                    ? "border-ink bg-ink text-bg"
                    : "border-border text-muted hover:border-ink/30 hover:text-ink",
                )}
              >
                {item.name}
                <span className="font-mono text-[10px] opacity-60">{item.count}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-border px-2 pt-4">
        <span className="min-w-0 flex-1 truncate text-[11.5px] text-muted" title={email}>
          {email}
        </span>
        <form action={logoutAction}>
          <button
            type="submit"
            aria-label="退出登录"
            className="grid size-9 place-items-center rounded-[6px] text-muted transition-colors hover:bg-subtle hover:text-ink md:size-7"
          >
            <LogoutIcon size={13} />
          </button>
        </form>
      </div>
    </div>
  );
}

function LinkPending() {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden
      className={cn(
        "size-1.5 rounded-full bg-current transition-opacity duration-150",
        pending ? "animate-pulse opacity-70" : "opacity-0",
      )}
    />
  );
}

function SkillGlyph() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3">
      <path d="M6.2 2.4 7.3 5.3l2.9 1.1-2.9 1.1-1.1 2.9-1.1-2.9L2.2 6.4l2.9-1.1z" strokeLinejoin="round" />
      <path d="M11.4 9.2l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6z" strokeLinejoin="round" />
    </svg>
  );
}

function RailButton({
  active,
  onClick,
  icon,
  label,
  count,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  count: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex h-9 w-full items-center gap-2 rounded-[6px] px-2 text-left text-[12.5px] transition-colors md:h-8",
        active ? "bg-subtle font-medium text-ink" : "text-muted hover:bg-subtle/60 hover:text-ink",
      )}
    >
      <span className="opacity-70">{icon}</span>
      <span className="flex-1 truncate">{label}</span>
      <span className="font-mono text-[10.5px] opacity-55">{count}</span>
    </button>
  );
}
