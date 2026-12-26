"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import * as m from "motion/react-m";
import {
  ArrowUpRightIcon,
  CheckIcon,
  PenIcon,
  TrashIcon,
} from "@/components/icons";
import { TagPill } from "@/components/tag-pill";
import { formatCardDate } from "@/lib/format";
import { spring } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { hostnameIsPrivate, safeHttpUrl, siteDomain } from "@/lib/validation";
import type { Bookmark } from "@/server/db/bookmarks";

type Actions = {
  selecting: boolean;
  selected: boolean;
  onToggleSelect: (id: string) => void;
  onOpen?: () => void;
  onEdit: () => void;
  onDelete: () => void;
};

const ICON_BUTTON =
  "tip-hint grid size-8 place-items-center rounded-[8px] text-muted transition-colors hover:bg-subtle hover:text-ink";

/** 档案卡 hover：父级弹簧上移（design.md §5.2）。 */
const CARD_VARIANTS = { hover: { y: -3 } };
const TILE_HOVER = { y: -2 };

function siteLetter(item: Pick<Bookmark, "siteName" | "url">): string {
  return (item.siteName || siteDomain(item.url) || "·").slice(0, 1).toUpperCase();
}

function publicFaviconHostname(rawUrl: string): string | null {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    if (!hostname || !hostname.includes(".") || hostnameIsPrivate(hostname)) return null;
    return hostname;
  } catch {
    return null;
  }
}

export function faviconCandidates(item: Pick<Bookmark, "faviconUrl" | "url">): string[] {
  const candidates: string[] = [];
  const push = (url: string | null) => {
    if (url && !candidates.includes(url)) candidates.push(url);
  };

  push(safeHttpUrl(item.faviconUrl));
  const hostname = publicFaviconHostname(item.url);
  if (hostname) {
    const encoded = encodeURIComponent(hostname);
    push(`https://icons.duckduckgo.com/ip3/${encoded}.ico`);
    push(`https://www.google.com/s2/favicons?domain=${encoded}&sz=64`);
  }
  return candidates;
}

const failedFaviconUrls = new Set<string>();
const MAX_FAILED_FAVICONS = 512;

export function resetFailedFaviconCache() {
  failedFaviconUrls.clear();
}

function FaviconImage({
  candidates,
  letter,
  size,
  plain,
}: {
  candidates: string[];
  letter: string;
  size: number;
  plain: boolean;
}) {
  const [, setAttempt] = useState(0);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const src = candidates.find((url) => !failedFaviconUrls.has(url));
  const loaded = Boolean(src && loadedSrc === src);

  useEffect(() => {
    if (!src) return;
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setLoadedSrc(src);
    }
  }, [src]);

  return (
    <span
      style={{ width: size, height: size }}
      className="relative inline-grid shrink-0 place-items-center overflow-hidden rounded-[4px]"
    >
      <span
        style={{ fontSize: Math.round(size * 0.58) }}
        className={cn(
          "grid size-full place-items-center font-mono font-semibold text-muted transition-opacity duration-150",
          !plain && "bg-subtle",
          loaded && "opacity-0",
        )}
      >
        {letter}
      </span>
      {src && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={imgRef}
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setLoadedSrc(src)}
          onError={() => {
            failedFaviconUrls.add(src);
            if (failedFaviconUrls.size > MAX_FAILED_FAVICONS) {
              failedFaviconUrls.delete(failedFaviconUrls.values().next().value!);
            }
            setAttempt((prev) => prev + 1);
          }}
          className={cn(
            "absolute inset-0 size-full object-contain transition-opacity duration-150",
            loaded ? "opacity-100" : "opacity-0",
          )}
        />
      )}
    </span>
  );
}

export function Favicon({ item, size = 18, plain = false }: { item: Pick<Bookmark, "url" | "faviconUrl" | "siteName">; size?: number; plain?: boolean }) {
  const candidates = faviconCandidates(item);
  const sourceKey = `${item.faviconUrl ?? ""}|${item.url}`;

  return (
    <FaviconImage
      key={sourceKey}
      candidates={candidates}
      letter={siteLetter(item)}
      size={size}
      plain={plain}
    />
  );
}

/** 左上角视觉锚点：带分类色细线的 favicon 底板。 */
export function FaviconPlate({ item, small = false }: { item: Bookmark; small?: boolean }) {
  return (
    <span className={cn("favicon-plate", small && "is-sm")} aria-hidden>
      <Favicon item={item} size={small ? 14 : 16} plain />
    </span>
  );
}

function Tags({ tags }: { tags: string[] }) {
  if (tags.length === 0) return null;
  const visible = tags.slice(0, 3);
  const overflow = tags.length - visible.length;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5">
      {visible.map((tag) => (
        <TagPill key={tag} variant="meta" label={tag} />
      ))}
      {overflow > 0 && <span className="pc-tag-overflow">+{overflow}</span>}
    </div>
  );
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest("a, button"));
}

function hasTextSelection(): boolean {
  return Boolean(typeof window !== "undefined" && window.getSelection()?.toString());
}

export function BookmarkCard({ item, ...actions }: { item: Bookmark } & Actions) {
  const domain = siteDomain(item.url);
  const href = safeHttpUrl(item.url) ?? undefined;
  const date = formatCardDate(item.createdAt);
  const snippet = item.summary?.trim() || item.note?.trim() || null;

  const activate = () => {
    if (actions.selecting) {
      actions.onToggleSelect(item.id);
      return;
    }
    actions.onOpen?.();
  };

  const handleCardClick = (event: MouseEvent<HTMLElement>) => {
    if (isInteractiveTarget(event.target) || hasTextSelection()) return;
    activate();
  };

  return (
    <m.article
      className={cn(
        "bookmark-card group",
        (actions.selecting || actions.onOpen) && "cursor-pointer",
        actions.selected && "is-selected",
      )}
      variants={CARD_VARIANTS}
      whileHover="hover"
      transition={spring}
      onClick={handleCardClick}
    >
      {actions.selecting ? (
        <button
          type="button"
          aria-label={actions.selected ? "取消选择" : "选择"}
          onClick={(event) => {
            event.stopPropagation();
            actions.onToggleSelect(item.id);
          }}
          className={cn(
            "absolute right-3 top-3 z-10 grid size-5 shrink-0 place-items-center rounded-[6px] border transition-colors",
            actions.selected
              ? "border-ink bg-ink text-bg"
              : "border-ink/25 bg-surface text-transparent",
          )}
        >
          <CheckIcon size={12} />
        </button>
      ) : (
        <div className="action-bar absolute right-3 top-3 z-10 max-md:opacity-100">
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="打开原站"
            data-tip="打开原站"
            onClick={(event) => event.stopPropagation()}
            className={ICON_BUTTON}
          >
            <ArrowUpRightIcon size={14} />
          </a>
          <button
            type="button"
            aria-label="编辑"
            data-tip="编辑"
            onClick={(event) => {
              event.stopPropagation();
              actions.onEdit();
            }}
            className={ICON_BUTTON}
          >
            <PenIcon size={14} />
          </button>
          <button
            type="button"
            aria-label="删除"
            data-tip="删除"
            onClick={(event) => {
              event.stopPropagation();
              actions.onDelete();
            }}
            className={ICON_BUTTON}
          >
            <TrashIcon size={14} />
          </button>
        </div>
      )}

      <header className="card-head">
        <FaviconPlate item={item} />
        <p className="card-meta">
          <span className="truncate">{domain}</span>
          {date && (
            <>
              <span aria-hidden className="opacity-50">·</span>
              <time dateTime={item.createdAt} className="shrink-0">{date}</time>
            </>
          )}
        </p>
      </header>

      <h3 className="card-title line-clamp-2">
        {actions.selecting || actions.onOpen ? (
          <button
            type="button"
            tabIndex={actions.selecting ? -1 : 0}
            onClick={(event) => {
              event.stopPropagation();
              activate();
            }}
            className="text-left transition-colors"
          >
            {item.title}
          </button>
        ) : (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="transition-colors"
          >
            {item.title}
          </a>
        )}
      </h3>

      {snippet && <p className="card-summary line-clamp-2">{snippet}</p>}

      <div className="card-foot">
        <Tags tags={item.tags} />
      </div>
    </m.article>
  );
}

export function BookmarkRow({ item, ...actions }: { item: Bookmark } & Actions) {
  const domain = siteDomain(item.url);
  const href = safeHttpUrl(item.url) ?? undefined;
  const snippet = item.summary?.trim() || item.note?.trim() || null;

  const activate = () => {
    if (actions.selecting) {
      actions.onToggleSelect(item.id);
      return;
    }
    actions.onOpen?.();
  };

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

      <FaviconPlate item={item} small />

      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          {actions.selecting || actions.onOpen ? (
            <button
              type="button"
              onClick={activate}
              className="truncate text-left text-[16px] font-medium tracking-[-0.012em] transition-colors hover:underline underline-offset-4"
            >
              {item.title}
            </button>
          ) : (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="truncate text-[16px] font-medium tracking-[-0.012em] transition-colors"
            >
              {item.title}
            </a>
          )}
          <span className="hidden shrink-0 font-mono text-[11px] text-muted sm:inline">
            {domain}
          </span>
        </div>
        {snippet && (
          <p className="mt-1 truncate text-[14px] text-muted">{snippet}</p>
        )}
      </div>

      <div className="hidden shrink-0 items-center gap-1.5 md:flex">
        {item.tags.slice(0, 3).map((tag) => (
          <TagPill key={tag} variant="meta" label={tag} />
        ))}
        {item.tags.length > 3 && (
          <span className="pc-tag-overflow">+{item.tags.length - 3}</span>
        )}
      </div>

      {!actions.selecting && (
        <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 max-md:opacity-100">
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="打开原站"
            data-tip="打开原站"
            onClick={(event) => event.stopPropagation()}
            className={ICON_BUTTON}
          >
            <ArrowUpRightIcon size={14} />
          </a>
          <button
            type="button"
            aria-label="编辑"
            data-tip="编辑"
            onClick={(event) => {
              event.stopPropagation();
              actions.onEdit();
            }}
            className={ICON_BUTTON}
          >
            <PenIcon size={14} />
          </button>
          <button
            type="button"
            aria-label="删除"
            data-tip="删除"
            onClick={(event) => {
              event.stopPropagation();
              actions.onDelete();
            }}
            className={ICON_BUTTON}
          >
            <TrashIcon size={14} />
          </button>
        </div>
      )}
    </div>
  );
}

export function BookmarkCompactCard({ item, ...actions }: { item: Bookmark } & Actions) {
  const domain = siteDomain(item.url);
  const href = safeHttpUrl(item.url) ?? undefined;

  const activate = () => {
    if (actions.selecting) {
      actions.onToggleSelect(item.id);
      return;
    }
    actions.onOpen?.();
  };

  const handleCardClick = (event: MouseEvent<HTMLElement>) => {
    if (isInteractiveTarget(event.target) || hasTextSelection()) return;
    activate();
  };

  return (
    <m.article
      className={cn(
        "folder-tile group",
        (actions.selecting || actions.onOpen) && "cursor-pointer",
      )}
      data-compact-bookmark
      whileHover={TILE_HOVER}
      transition={spring}
      onClick={handleCardClick}
    >
      <span className="folder-plate">
        <Favicon item={item} plain />
      </span>

      <span className="min-w-0">
        {actions.selecting || actions.onOpen ? (
          <button
            type="button"
            tabIndex={actions.selecting ? -1 : 0}
            onClick={(event) => {
              event.stopPropagation();
              activate();
            }}
            className="folder-name w-full text-left transition-colors"
          >
            {item.title}
          </button>
        ) : (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="folder-name transition-colors"
          >
            {item.title}
          </a>
        )}
        <span className="folder-meta mt-1">
          <span className="folder-count truncate">{domain}</span>
        </span>
      </span>

      {actions.selecting ? (
        <button
          type="button"
          aria-label={actions.selected ? "取消选择" : "选择"}
          onClick={(event) => {
            event.stopPropagation();
            actions.onToggleSelect(item.id);
          }}
          className={cn(
            "grid size-5 shrink-0 place-items-center rounded-[6px] border transition-colors",
            actions.selected
              ? "border-ink bg-ink text-bg"
              : "border-ink/25 bg-surface text-transparent",
          )}
        >
          <CheckIcon size={12} />
        </button>
      ) : (
        <span className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 max-md:opacity-100">
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="打开原站"
            data-tip="打开原站"
            onClick={(event) => event.stopPropagation()}
            className={ICON_BUTTON}
          >
            <ArrowUpRightIcon size={13} />
          </a>
          <button
            type="button"
            aria-label="编辑"
            data-tip="编辑"
            onClick={(event) => {
              event.stopPropagation();
              actions.onEdit();
            }}
            className={ICON_BUTTON}
          >
            <PenIcon size={13} />
          </button>
          <button
            type="button"
            aria-label="删除"
            data-tip="删除"
            onClick={(event) => {
              event.stopPropagation();
              actions.onDelete();
            }}
            className={ICON_BUTTON}
          >
            <TrashIcon size={13} />
          </button>
        </span>
      )}
    </m.article>
  );
}

export function BookmarkCompactRow({ item, ...actions }: { item: Bookmark } & Actions) {
  const domain = siteDomain(item.url);
  const href = safeHttpUrl(item.url) ?? undefined;

  const activate = () => {
    if (actions.selecting) {
      actions.onToggleSelect(item.id);
      return;
    }
    actions.onOpen?.();
  };

  return (
    <div
      className="folder-tree-row group/row border-b border-border/70 pr-3 last:border-b-0"
      data-compact-bookmark-row
    >
      {actions.selecting && (
        <button
          type="button"
          aria-label={actions.selected ? "取消选择" : "选择"}
          onClick={() => actions.onToggleSelect(item.id)}
          className={cn(
            "ml-3 grid size-5 shrink-0 place-items-center rounded-[6px] border transition-colors",
            actions.selected
              ? "border-ink bg-ink text-bg"
              : "border-ink/25 bg-surface text-transparent",
          )}
        >
          <CheckIcon size={12} />
        </button>
      )}
      <span className={cn("shrink-0", !actions.selecting && "ml-3")}>
        <Favicon item={item} />
      </span>

      {actions.selecting || actions.onOpen ? (
        <button
          type="button"
          onClick={activate}
          className="min-w-0 flex-1 truncate py-2.5 text-left text-[12.5px] font-medium hover:underline underline-offset-4"
        >
          {item.title}
        </button>
      ) : (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="min-w-0 flex-1 truncate py-2.5 text-[12.5px] font-medium"
        >
          {item.title}
        </a>
      )}

      <span className="hidden shrink-0 font-mono text-[10.5px] text-muted/70 sm:block">
        {domain}
      </span>

      {!actions.selecting && (
        <div className="row-actions">
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="打开原站"
            data-tip="打开原站"
            onClick={(event) => event.stopPropagation()}
            className={ICON_BUTTON}
          >
            <ArrowUpRightIcon size={12} />
          </a>
          <button
            type="button"
            aria-label="编辑"
            data-tip="编辑"
            onClick={(event) => {
              event.stopPropagation();
              actions.onEdit();
            }}
            className={ICON_BUTTON}
          >
            <PenIcon size={12} />
          </button>
          <button
            type="button"
            aria-label="删除"
            data-tip="删除"
            onClick={(event) => {
              event.stopPropagation();
              actions.onDelete();
            }}
            className={ICON_BUTTON}
          >
            <TrashIcon size={12} />
          </button>
        </div>
      )}
    </div>
  );
}
