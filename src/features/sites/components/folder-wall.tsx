"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Variants } from "motion/react";
import * as m from "motion/react-m";
import { FolderIcon } from "@/components/icons";
import { SITE_PREVIEW_SIZE } from "@/lib/kinds";
import { groupCollection } from "@/features/collection/local-collection";
import { spring } from "@/lib/motion";
import { safeImageUrl, siteDomain } from "@/lib/validation";
import { groupByParent, UNFILED } from "@/features/collection/folders";
import { useFolderPreview } from "@/features/collection/components/use-folder-preview";
import type { SitePreview, Folder, SortKey } from "@/server/db/bookmarks";
import { Favicon } from "./bookmark-card";

/** 同时加载的文件夹预览数（布局重构需求 §2：最多 3 个并发）。 */
export const WALL_PREVIEW_CONCURRENCY = 3;
const FOLDER_COLORS = 6;

type Pocket = { id: string; name: string; count: number; color: string; subfolders: Folder[] };
type CardCustom = { offset: number; order: number };

/** 悬停：文件夹轻微倾斜上浮（≤ 3°）。 */
const POCKET_VARIANTS: Variants = {
  rest: { y: 0, rotate: 0 },
  hover: { y: -4, rotate: -1.2 },
};

/** 袋中小卡：静止时微微错开，悬停时以弹簧扇形探出，相邻错开 30ms。 */
const CARD_VARIANTS: Variants = {
  rest: ({ offset }: CardCustom) => ({ x: offset * 4, y: Math.abs(offset) * 3, rotate: offset * 2.4 }),
  hover: ({ offset, order }: CardCustom) => ({
    x: offset * 18,
    y: -22 + Math.abs(offset) * 6,
    rotate: offset * 7,
    transition: { ...spring, delay: order * 0.03 },
  }),
};

/**
 * 网站首页文件夹墙（布局重构步骤 4）：一级文件夹 + 未分类各画成一个实体文件夹，
 * 优先展示首屏预览或本地分组，缺少时进入视口才加载（复用单文件夹查询与列表缓存，最多 3 个并发）。
 */
export function FolderWall({
  userId,
  folders,
  unfiledCount,
  initialPreviews,
  onBrowse,
  sort,
  onOpen,
}: {
  userId?: string;
  folders: Folder[];
  unfiledCount: number;
  initialPreviews?: SitePreview[];
  onBrowse?: () => void;
  sort: SortKey;
  onOpen: (id: string) => void;
}) {
  const preview = useFolderPreview({ userId, kind: "site", folders, sort });
  // 袋口数据只有展示字段，不能作为浮层、搜索或列表的完整数据。
  const seed = useMemo(() => initialPreviews && groupCollection(initialPreviews), [initialPreviews]);
  const ensureRef = useRef(preview.ensure);
  ensureRef.current = preview.ensure;
  const queue = useRef<string[]>([]);
  const requested = useRef(new Set<string>());
  const running = useRef(0);

  useEffect(() => () => {
    queue.current = [];
    requested.current = new Set();
  }, []);

  const pump = useCallback(() => {
    while (running.current < WALL_PREVIEW_CONCURRENCY && queue.current.length > 0) {
      const id = queue.current.shift() as string;
      running.current += 1;
      void ensureRef.current(id).finally(() => {
        running.current -= 1;
        pump();
      });
    }
  }, []);

  const request = useCallback(
    (id: string) => {
      if (requested.current.has(id)) return;
      requested.current.add(id);
      queue.current.push(id);
      pump();
    },
    [pump],
  );

  const pockets = useMemo<Pocket[]>(() => {
    const children = groupByParent(folders);
    const roots = children.get(null) ?? [];
    const list: Pocket[] = roots.map((item, index) => ({
      id: item.id,
      name: item.name,
      count: item.count,
      color: `var(--folder-${(index % FOLDER_COLORS) + 1})`,
      subfolders: children.get(item.id) ?? [],
    }));
    if (unfiledCount > 0) {
      list.push({ id: UNFILED, name: "未分类", count: unfiledCount, color: "var(--muted)", subfolders: [] });
    }
    return list;
  }, [folders, unfiledCount]);

  return (
    <div
      className="folder-wall" role="list" aria-label="文件夹"
      onPointerEnter={e => { if (e.pointerType !== "touch") onBrowse?.(); }}
      onFocus={e => { if (e.target.matches(":focus-visible")) onBrowse?.(); }}
    >
      {pockets.map((pocket, index) => (
        <div key={pocket.id} role="listitem">
          <FolderPocket
            pocket={pocket}
            index={index}
            preview={seed ? { items: seed.get(pocket.id) ?? [] } : preview.get(pocket.id)}
            onVisible={seed || preview.local ? undefined : request}
            onOpen={onOpen}
          />
        </div>
      ))}
    </div>
  );
}

function FolderPocket({
  pocket,
  index,
  preview,
  onVisible,
  onOpen,
}: {
  pocket: Pocket;
  index: number;
  preview: { items: SitePreview[]; loading?: boolean; error?: string | null };
  onVisible?: (id: string) => void;
  onOpen: (id: string) => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);

  // 进入视口（提前 200px）才请求预览；空文件夹不请求。
  useEffect(() => {
    const node = ref.current;
    if (!onVisible || !node || pocket.count === 0 || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        onVisible(pocket.id);
      },
      { rootMargin: "200px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [pocket.id, pocket.count, onVisible]);

  const items = preview.items.slice(0, SITE_PREVIEW_SIZE);
  const fillers = pocket.subfolders.slice(0, SITE_PREVIEW_SIZE - items.length);
  const shown = items.length + fillers.length;
  const ghosts = preview.loading && shown === 0 ? 3 : 0;
  const total = shown || ghosts;
  const custom = (order: number): CardCustom => ({ offset: order - (total - 1) / 2, order });

  const foot = preview.error
    ? "预览加载失败"
    : pocket.count === 0
      ? "空文件夹"
      : pocket.subfolders.length > 0
        ? `${pocket.subfolders.length} 个子文件夹`
        : `${pocket.count} 条收藏`;

  return (
    <m.button
      ref={ref}
      type="button"
      className="folder-pocket"
      style={{ "--folder": pocket.color } as React.CSSProperties}
      data-unfiled={pocket.id === UNFILED || undefined}
      aria-label={`打开文件夹 ${pocket.name}，${pocket.count} 条`}
      initial="rest"
      animate="rest"
      whileHover="hover"
      whileFocus="hover"
      variants={POCKET_VARIANTS}
      transition={spring}
      onClick={() => onOpen(pocket.id)}
    >
      <span className="pocket-back" aria-hidden>
        <span className="pocket-tab">
          <span className="pocket-name">{pocket.name}</span>
          <span className="pocket-tab-count">· {pocket.count}</span>
        </span>
        <span className="pocket-paper" />
        <span className="pocket-index">{String(index + 1).padStart(2, "0")}</span>
      </span>

      <span className="pocket-cards" aria-hidden>
        {items.map((item, order) => (
          <PreviewCard key={item.id} item={item} custom={custom(order)} />
        ))}
        {fillers.map((folder, order) => (
          <m.span
            key={folder.id}
            className="pocket-card is-folder"
            custom={custom(items.length + order)}
            variants={CARD_VARIANTS}
            transition={spring}
          >
            <span className="pocket-thumb is-folder">
              <FolderIcon size={18} />
            </span>
            <span className="pocket-card-title">{folder.name}</span>
          </m.span>
        ))}
        {Array.from({ length: ghosts }, (_, order) => (
          <m.span
            key={`ghost-${order}`}
            className="pocket-card is-ghost"
            custom={custom(order)}
            variants={CARD_VARIANTS}
            transition={spring}
          />
        ))}
      </span>

      <span className="pocket-front" aria-hidden>
        <span className="pocket-foot">{foot}</span>
      </span>
    </m.button>
  );
}

function PreviewCard({ item, custom }: { item: SitePreview; custom: CardCustom }) {
  const [broken, setBroken] = useState(false);
  const cover = safeImageUrl(item.coverUrl);
  const letter = (item.siteName || siteDomain(item.url) || "·").slice(0, 1).toUpperCase();

  return (
    <m.span className="pocket-card" custom={custom} variants={CARD_VARIANTS} transition={spring}>
      <Favicon item={item} size={14} />
      {cover && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className="pocket-thumb"
          src={cover}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setBroken(true)}
        />
      ) : (
        <span className="pocket-thumb is-letter">{letter}</span>
      )}
      <span className="pocket-card-title">{item.title}</span>
    </m.span>
  );
}
