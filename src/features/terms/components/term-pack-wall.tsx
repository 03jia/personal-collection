"use client";

import { useEffect, useMemo, useRef, type CSSProperties } from "react";
import { useReducedMotion, type Variants } from "motion/react";
import * as m from "motion/react-m";
import { useFolderPreview } from "@/features/collection/components/use-folder-preview";
import { groupByParent, UNFILED } from "@/features/collection/folders";
import { spring } from "@/lib/motion";
import { parseTermMeta } from "@/lib/term-meta";
import type { Bookmark, Folder, SortKey } from "@/server/db/bookmarks";

export function packColor(index: number) {
  return index < 0 ? "var(--muted)" : `var(--folder-${index % 6 + 1})`;
}

const fan: Variants = {
  rest: (offset: number) => ({ rotate: offset * 5, y: Math.abs(offset) * 8 }),
  hover: (offset: number) => ({ rotate: offset * 10, x: offset * 7, y: -20 + Math.abs(offset) * 10 }),
};

function packsOf(folders: Folder[], unfiledCount: number, sorted?: Bookmark[]) {
  const children = groupByParent(folders);
  const roots = children.get(null) ?? [];
  const packs = roots.map((root, index) => ({
    id: root.id, name: root.name, color: packColor(index), count: root.count, items: [] as Bookmark[],
    children: (children.get(root.id) ?? []).map(child => child.name),
  }));
  // 服务端的根计数已含子领域，只有完整快照才需要重新分组计数。
  const byFolder = new Map<string, typeof packs[number]>();
  roots.forEach((root, index) => {
    const stack = [root];
    while (stack.length) {
      const folder = stack.pop()!;
      if (byFolder.has(folder.id)) continue;
      byFolder.set(folder.id, packs[index]);
      stack.push(...(children.get(folder.id) ?? []));
    }
  });
  if (unfiledCount) {
    const pack = { id: UNFILED, name: "未分类", color: packColor(-1), count: unfiledCount, items: [], children: [] };
    byFolder.set(UNFILED, pack);
    packs.push(pack);
  }
  if (sorted) {
    for (const term of sorted) byFolder.get(term.folderId ?? UNFILED)?.items.push(term);
    for (const pack of packs) pack.count = pack.items.length;
  }
  return packs;
}

function hints(items: Bookmark[], children: string[]) {
  const counts = new Map<string, number>();
  for (const item of items) for (const tag of item.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return (counts.size ? [...counts].sort((a, b) => b[1] - a[1]).map(([name]) => name) : children).slice(0, 3);
}

export function TermPackWall({ userId, folders, sorted, sort, unfiledCount, onOpen }: {
  userId: string;
  folders: Folder[];
  sorted?: Bookmark[];
  sort: SortKey;
  unfiledCount: number;
  onOpen: (id: string) => void;
}) {
  const packs = useMemo(() => packsOf(folders, unfiledCount, sorted), [folders, unfiledCount, sorted]);
  const reduced = useReducedMotion();
  const wall = useRef<HTMLDivElement>(null);
  const { ensure, get } = useFolderPreview({ userId, kind: "term", folders, sort });

  // 分页回退时复用列表的第一页缓存，最多同时预取三个可见卡包。
  useEffect(() => {
    if (sorted || !wall.current || typeof IntersectionObserver === "undefined") return;
    let active = true;
    let running = 0;
    const queue: string[] = [];
    function pump() {
      while (active && running < 3 && queue.length) {
        running++;
        void ensure(queue.shift()!).finally(() => { running--; pump(); });
      }
    }
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {
        observer.unobserve(entry.target);
        queue.push((entry.target as HTMLElement).dataset.preview!);
      }
      pump();
    }, { rootMargin: "200px" });
    wall.current.querySelectorAll("[data-preview]").forEach(node => observer.observe(node));
    return () => { active = false; observer.disconnect(); };
  }, [sorted, packs, ensure]);

  return <div className="folder-wall term-wall" aria-label="术语卡包墙" role="list" ref={wall}>
    {packs.map((pack, index) => {
      const preview = get(pack.id);
      const items = sorted ? pack.items : preview.items;
      const cards = items.slice(0, 3);
      const labels = hints(items, pack.children);
      return <div role="listitem" key={pack.id}>
        <m.button type="button" className="term-pack" style={{ "--folder": pack.color } as CSSProperties}
          aria-label={`打开卡包 ${pack.name}，${pack.count} 条`} onClick={() => onOpen(pack.id)}
          data-preview={pack.count ? pack.id : undefined}
          initial="rest" animate="rest" whileHover={reduced ? undefined : "hover"} whileFocus={reduced ? undefined : "hover"}
          variants={{ rest: { y: 0 }, hover: { y: -3 } }} transition={spring}>
          <span className="term-pack-back" />
          <span className="term-fan">
            {cards.map((item, i) => <m.span key={item.id} className="term-slip"
              variants={fan} custom={i - (cards.length - 1) / 2} transition={spring}>
              <span className="truncate">{item.title}</span>
              <span className="term-en truncate">{parseTermMeta(item.meta).en || item.summary}</span>
            </m.span>)}
            {!cards.length && <span className="term-pack-empty">
              {!pack.count ? "空卡包" : preview.error ? "预览加载失败" : "正在加载…"}
            </span>}
          </span>
          <span className="pocket-front term-pack-face">
            <span className="flex items-center gap-3">
              <span className="font-mono text-xs">{String(index + 1).padStart(2, "0")}</span>
              <span className="term-name truncate">{pack.name}</span>
              <span className="ml-auto shrink-0 font-mono text-sm">{pack.count} 条</span>
            </span>
            <span className="truncate text-sm">{labels.join(" · ") || (pack.count ? "打开卡包翻阅" : "添加第一条术语")}</span>
          </span>
        </m.button>
      </div>;
    })}
  </div>;
}
