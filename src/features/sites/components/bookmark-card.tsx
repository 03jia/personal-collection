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
  "tip-hint grid size-6 place-items-center rounded-[5px] text-muted transition-colors hover:bg-subtle hover:text-ink";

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
        className="size-4 rounded-[3px] object-contain"
      />
    );
  }

  return (
    <span className="grid size-4 place-items-center rounded-[3px] bg-subtle font-mono text-[9px] font-semibold text-muted">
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
        className="h-full w-full object-cover transition-transform duration-[600ms] group-hover:scale-[1.03]"
      />
    );
  }

  return (
    <div className="paper-grid flex h-full w-full items-center justify-center">
      <span className="rounded-[6px] bg-surface/85 px-2.5 py-1 font-mono text-[17px] font-semibold text-muted">
        {(item.siteName || siteDomain(item.url) || "·").slice(0, 1).toUpperCase()}
      </span>
    </div>
  );
}

function Tags({ tags }: { tags: string[] }) {
  if (tags.length === 0) return null;
  return (
    <div className="mt-2.5 flex flex-wrap gap-1">
      {tags.slice(0, 4).map((tag) => (
        <span
          key={tag}
          className="rounded-full border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted"
        >
          {tag}
        </span>
      ))}
    </div>
  );
}

export function BookmarkCard({ item, ...actions }: { item: Bookmark } & Actions) {
  const domain = siteDomain(item.url);

  return (
    <article
      className={cn(
        "group relative flex h-full flex-col overflow-hidden rounded-card border bg-surface transition-all duration-200",
        actions.selected
          ? "border-ink/45 shadow-card"
          : "border-border hover:-translate-y-0.5 hover:border-ink/25 hover:shadow-float",
      )}
    >
      <div className="relative aspect-[16/7] max-h-[150px] overflow-hidden border-b border-border bg-subtle">
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          tabIndex={actions.selecting ? -1 : 0}
          className="block h-full w-full"
        >
          <Cover item={item} />
        </a>

        {actions.selecting ? (
          <button
            type="button"
            aria-label={actions.selected ? "取消选择" : "选择"}
            onClick={() => actions.onToggleSelect(item.id)}
            className={cn(
              "absolute left-2 top-2 grid size-5 place-items-center rounded-[5px] border transition-colors",
              actions.selected
                ? "border-ink bg-ink text-bg"
                : "border-ink/25 bg-surface/90 text-transparent",
            )}
          >
            <CheckIcon size={11} />
          </button>
        ) : (
          <div className="pointer-events-none absolute right-1.5 top-1.5 z-10 flex gap-0.5 rounded-[6px] border border-border bg-surface/95 p-0.5 opacity-0 shadow-card transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100 max-md:pointer-events-auto max-md:opacity-100">
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="打开原站"
              data-tip="打开"
              className={ICON_BUTTON}
            >
              <ArrowUpRightIcon size={11} />
            </a>
            <button
              type="button"
              aria-label="编辑"
              data-tip="编辑"
              onClick={actions.onEdit}
              className={ICON_BUTTON}
            >
              <PenIcon size={11} />
            </button>
            <button
              type="button"
              aria-label={actions.archivedView ? "恢复" : "归档"}
              data-tip={actions.archivedView ? "恢复" : "归档"}
              onClick={actions.onArchive}
              className={ICON_BUTTON}
            >
              <ArchiveIcon size={11} />
            </button>
            <button
              type="button"
              aria-label="删除"
              data-tip="删除"
              onClick={actions.onDelete}
              className={ICON_BUTTON}
            >
              <TrashIcon size={11} />
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col p-3.5">
        <div className="flex items-center gap-1.5 text-[11px] text-muted">
          <Favicon item={item} />
          <span className="truncate font-mono">{domain}</span>
        </div>
        <h3 className="mt-2 line-clamp-2 text-[13.5px] font-medium leading-snug tracking-[-0.01em]">
          <a href={item.url} target="_blank" rel="noopener noreferrer" className="hover:underline hover:underline-offset-2">
            {item.title}
          </a>
        </h3>
        {item.summary && (
          <p className="mt-1.5 line-clamp-2 text-[12px] leading-relaxed text-muted">{item.summary}</p>
        )}
        {item.note && (
          <p className="mt-2 border-l-2 border-border pl-2 text-[11.5px] leading-relaxed text-muted">
            {item.note}
          </p>
        )}
        <Tags tags={item.tags} />
      </div>
    </article>
  );
}

export function BookmarkRow({ item, ...actions }: { item: Bookmark } & Actions) {
  const domain = siteDomain(item.url);

  return (
    <div
      className={cn(
        "group flex items-center gap-3 border-b border-border px-3.5 py-2.5 last:border-b-0 transition-colors",
        actions.selected ? "bg-subtle/70" : "hover:bg-subtle/40",
      )}
    >
      {actions.selecting && (
        <button
          type="button"
          aria-label={actions.selected ? "取消选择" : "选择"}
          onClick={() => actions.onToggleSelect(item.id)}
          className={cn(
            "grid size-5 shrink-0 place-items-center rounded-[5px] border transition-colors",
            actions.selected
              ? "border-ink bg-ink text-bg"
              : "border-ink/25 text-transparent",
          )}
        >
          <CheckIcon size={11} />
        </button>
      )}

      <Favicon item={item} />

      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="truncate text-[13px] font-medium hover:underline hover:underline-offset-2"
          >
            {item.title}
          </a>
          <span className="hidden shrink-0 font-mono text-[10.5px] text-muted sm:inline">{domain}</span>
        </div>
        {item.summary && (
          <p className="mt-0.5 truncate text-[11.5px] text-muted">{item.summary}</p>
        )}
      </div>

      <div className="hidden shrink-0 items-center gap-1 md:flex">
        {item.tags.slice(0, 3).map((tag) => (
          <span
            key={tag}
            className="rounded-full border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted"
          >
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
          <PenIcon size={11} />
        </button>
        <button
          type="button"
          aria-label={actions.archivedView ? "恢复" : "归档"}
          data-tip={actions.archivedView ? "恢复" : "归档"}
          onClick={actions.onArchive}
          className={ICON_BUTTON}
        >
          <ArchiveIcon size={11} />
        </button>
        <button
          type="button"
          aria-label="删除"
          data-tip="删除"
          onClick={actions.onDelete}
          className={ICON_BUTTON}
        >
          <TrashIcon size={11} />
        </button>
      </div>
    </div>
  );
}
