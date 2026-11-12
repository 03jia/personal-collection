"use client";

import { useState } from "react";
import {
  ArchiveIcon,
  ArrowUpRightIcon,
  CheckIcon,
  PenIcon,
  TrashIcon,
} from "@/components/icons";
import { cn } from "@/lib/utils";
import { formatCount } from "@/lib/format";
import { parseModelMeta } from "@/lib/kinds";
import { siteDomain } from "@/lib/validation";
import type { Bookmark } from "@/server/db/bookmarks";

type Actions = {
  archivedView: boolean;
  selecting: boolean;
  selected: boolean;
  onToggleSelect: (id: string) => void;
  onEdit: () => void;
  onArchive: () => void;
  onDelete: () => void;
};

const ICON_BUTTON =
  "tip-hint grid size-8 place-items-center rounded-[8px] text-muted transition-colors hover:bg-subtle hover:text-ink";

function Favicon({ item }: { item: Bookmark }) {
  const [broken, setBroken] = useState(false);
  const letter = (item.siteName || siteDomain(item.url) || "·").slice(0, 1).toUpperCase();

  if (item.faviconUrl && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={item.faviconUrl}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className="size-[18px] rounded-[4px] object-contain"
      />
    );
  }

  return (
    <span className="grid size-[18px] place-items-center rounded-[4px] bg-subtle font-mono text-[10px] font-semibold text-muted">
      {letter}
    </span>
  );
}

function Cover({ item }: { item: Bookmark }) {
  const [broken, setBroken] = useState(false);

  if (item.coverUrl && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={item.coverUrl}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className="h-full w-full object-cover"
      />
    );
  }

  return (
    <div className="paper-grid flex h-full w-full items-center justify-center">
      <span className="rounded-[10px] bg-surface/85 px-3.5 py-1.5 font-mono text-[22px] font-semibold text-muted">
        {(item.siteName || siteDomain(item.url) || "·").slice(0, 1).toUpperCase()}
      </span>
    </div>
  );
}

function modelLine(item: Bookmark): string | null {
  if (item.kind !== "model") return null;
  const meta = parseModelMeta(item.meta);
  const parts = [
    meta?.provider,
    meta?.contextWindow ? `${formatCount(meta.contextWindow)} tokens` : null,
    meta?.pricing,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : null;
}

function Tags({ tags }: { tags: string[] }) {
  if (tags.length === 0) return null;
  return (
    <div className="mt-3.5 flex flex-wrap gap-1.5">
      {tags.slice(0, 4).map((tag) => (
        <span key={tag} className="tag">
          {tag}
        </span>
      ))}
    </div>
  );
}

export function BookmarkCard({ item, ...actions }: { item: Bookmark } & Actions) {
  const domain = siteDomain(item.url);
  const model = modelLine(item);

  return (
    <article
      className={cn(
        "bookmark-card group",
        actions.selected && "is-selected",
      )}
    >
      <div className="cover-frame">
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          tabIndex={actions.selecting ? -1 : 0}
          className="block h-full w-full"
        >
          <Cover item={item} />
        </a>
      </div>

      {actions.selecting ? (
        <button
          type="button"
          aria-label={actions.selected ? "取消选择" : "选择"}
          onClick={() => actions.onToggleSelect(item.id)}
          className={cn(
            "absolute left-3 top-3 z-10 grid size-8 place-items-center rounded-[9px] border shadow-[0_8px_18px_-14px_rgb(28_25_23/0.7)] transition-colors",
            actions.selected
              ? "border-ink bg-ink text-bg"
              : "border-ink/20 bg-surface/92 text-transparent backdrop-blur-md",
          )}
        >
          <CheckIcon size={13} />
        </button>
      ) : (
        <div className="action-bar absolute right-3 top-3 z-10 max-md:opacity-100">
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="打开原站"
            data-tip="打开"
            className={ICON_BUTTON}
          >
            <ArrowUpRightIcon size={14} />
          </a>
          <button
            type="button"
            aria-label="编辑"
            data-tip="编辑"
            onClick={actions.onEdit}
            className={ICON_BUTTON}
          >
            <PenIcon size={14} />
          </button>
          <button
            type="button"
            aria-label={actions.archivedView ? "恢复" : "归档"}
            data-tip={actions.archivedView ? "恢复" : "归档"}
            onClick={actions.onArchive}
            className={ICON_BUTTON}
          >
            <ArchiveIcon size={14} />
          </button>
          <button
            type="button"
            aria-label="删除"
            data-tip="删除"
            onClick={actions.onDelete}
            className={ICON_BUTTON}
          >
            <TrashIcon size={14} />
          </button>
        </div>
      )}

      <div className="card-body">
        <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.02em] text-muted">
          <Favicon item={item} />
          <span className="truncate">{domain}</span>
        </div>
        <h3 className="card-title line-clamp-2">
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="transition-colors"
          >
            {item.title}
          </a>
        </h3>
        {model && (
          <p className="mt-1.5 truncate font-mono text-[10.5px] text-muted">{model}</p>
        )}
        {item.summary && (
          <p className="card-summary line-clamp-3">{item.summary}</p>
        )}
        {item.note && (
          <p className="card-note line-clamp-2">{item.note}</p>
        )}
        <div className="mt-auto">
          <Tags tags={item.tags} />
        </div>
      </div>
    </article>
  );
}

export function BookmarkRow({ item, ...actions }: { item: Bookmark } & Actions) {
  const domain = siteDomain(item.url);
  const model = modelLine(item);

  return (
    <div
      className={cn(
        "list-row group",
        actions.selected && "is-selected",
      )}
    >
      {actions.selecting && (
        <button
          type="button"
          aria-label={actions.selected ? "取消选择" : "选择"}
          onClick={() => actions.onToggleSelect(item.id)}
          className={cn(
            "grid size-6 shrink-0 place-items-center rounded-[7px] border transition-colors",
            actions.selected
              ? "border-ink bg-ink text-bg"
              : "border-ink/25 text-transparent",
          )}
        >
          <CheckIcon size={13} />
        </button>
      )}

      <Favicon item={item} />

      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="truncate text-[16px] font-medium tracking-[-0.012em] transition-colors"
          >
            {item.title}
          </a>
          <span className="hidden shrink-0 font-mono text-[11px] text-muted sm:inline">
            {domain}
          </span>
        </div>
        {model && (
          <p className="mt-0.5 truncate font-mono text-[10.5px] text-muted">{model}</p>
        )}
        {item.summary && (
          <p className="mt-1 truncate text-[14px] text-muted">{item.summary}</p>
        )}
      </div>

      <div className="hidden shrink-0 items-center gap-1.5 md:flex">
        {item.tags.slice(0, 3).map((tag) => (
          <span key={tag} className="tag">
            {tag}
          </span>
        ))}
      </div>

      <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 max-md:opacity-100">
        <button
          type="button"
          aria-label="编辑"
          data-tip="编辑"
          onClick={actions.onEdit}
          className={ICON_BUTTON}
        >
          <PenIcon size={14} />
        </button>
        <button
          type="button"
          aria-label={actions.archivedView ? "恢复" : "归档"}
          data-tip={actions.archivedView ? "恢复" : "归档"}
          onClick={actions.onArchive}
          className={ICON_BUTTON}
        >
          <ArchiveIcon size={14} />
        </button>
        <button
          type="button"
          aria-label="删除"
          data-tip="删除"
          onClick={actions.onDelete}
          className={ICON_BUTTON}
        >
          <TrashIcon size={14} />
        </button>
      </div>
    </div>
  );
}
