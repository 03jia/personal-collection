"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import { ChevronIcon, ChevronLeftIcon } from "@/components/icons";
import { useHotkey } from "@/components/use-hotkey";
import { spring } from "@/lib/motion";
import { parseTermMeta } from "@/lib/term-meta";
import type { Bookmark } from "@/server/db/bookmarks";
import { TermActions, TermTags, type TermControls } from "./term-controls";

export function TermFlipStage({ items, total, controls, color, more, onNearEnd }: {
  items: Bookmark[];
  total: number;
  controls: TermControls;
  color: string;
  more?: ReactNode;
  onNearEnd?: () => void;
}) {
  const [current, setCurrent] = useState(items[0].id);
  const [direction, setDirection] = useState(1);
  const reduced = useReducedMotion();
  const touch = useRef<{ x: number; y: number } | null>(null);
  const strip = useRef<HTMLDivElement>(null);
  const index = Math.max(0, items.findIndex(item => item.id === current));
  const term = items[index];
  const meta = parseTermMeta(term.meta);
  const multiple = items.length > 1;
  const next = (delta: number) => items[(index + delta + items.length) % items.length];

  function step(delta: number) {
    if (!multiple) return;
    setDirection(Math.sign(delta));
    setCurrent(next(delta).id);
  }
  useHotkey("ArrowLeft", () => step(-1), multiple);
  useHotkey("ArrowRight", () => step(1), multiple);
  useEffect(() => {
    if (index >= items.length - 3) onNearEnd?.();
  }, [index, items.length, onNearEnd]);
  useEffect(() => {
    const node = strip.current;
    const active = node?.querySelector<HTMLElement>('[aria-current="true"]');
    if (node && active) node.scrollLeft = active.offsetLeft - (node.clientWidth - active.offsetWidth) / 2;
  }, [term.id]);

  function neighbor(delta: number) {
    if (!multiple) return null;
    const item = next(delta);
    const en = parseTermMeta(item.meta).en;
    return <button type="button" className="term-neighbor" onClick={() => step(delta)}>
      <span className="flex items-center gap-1 text-sm text-muted">
        {delta < 0 ? <><ChevronLeftIcon />上一张</> : <>下一张<ChevronIcon /></>}
      </span>
      <span className="term-name line-clamp-3">{item.title}</span>
      {en && <span className="term-en line-clamp-2">{en}</span>}
    </button>;
  }

  return <section className="term-stage" aria-label="翻牌台" style={{ "--folder": color } as CSSProperties}>
    <div className="term-deck">
      {neighbor(-1)}
      <article className="term-main term-paper"
        onTouchStart={event => {
          const first = event.touches[0];
          touch.current = event.touches.length === 1 ? { x: first.clientX, y: first.clientY } : null;
        }}
        onTouchCancel={() => { touch.current = null; }}
        onTouchEnd={event => {
          if (!touch.current) return;
          const dx = event.changedTouches[0].clientX - touch.current.x;
          const dy = event.changedTouches[0].clientY - touch.current.y;
          touch.current = null;
          if (Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(dy)) step(dx < 0 ? 1 : -1);
        }}>
        <m.div key={term.id} initial={reduced ? false : { x: direction * 18, opacity: 0.6 }}
          animate={{ x: 0, opacity: 1 }} transition={spring} className="space-y-4">
          <div className="flex items-start justify-between gap-3" aria-live="polite" aria-atomic="true">
            <div className="min-w-0">
              <h2 className="term-name">{term.title}</h2>
              {meta.en && <p className="term-en">{meta.en}</p>}
            </div>
            <span className="shrink-0 font-mono text-sm text-muted">{String(index + 1).padStart(2, "0")} / {total}</span>
          </div>
          <p className="leading-relaxed">{term.summary}</p>
          <div className="term-instruction">
            <h3 className="form-label">AI 指令</h3>
            <p>{term.note}</p>
          </div>
          {meta.caution && <p className="text-sm leading-relaxed text-muted">注意事项 · {meta.caution}</p>}
          <TermTags term={term} onTag={controls.onTag} />
        </m.div>
        <div className="term-actions">
          {multiple && <>
            <button className="icon-button" type="button" aria-label="上一张" onClick={() => step(-1)}><ChevronLeftIcon size={18} /></button>
            <button className="icon-button" type="button" aria-label="下一张" onClick={() => step(1)}><ChevronIcon size={18} /></button>
          </>}
          <TermActions term={term} controls={controls} mode="flip" />
        </div>
      </article>
      {neighbor(1)}
    </div>
    <div className="term-jump" ref={strip} role="group" aria-label="词条直达">
      {items.map((item, i) => <button type="button" key={item.id} aria-current={i === index}
        className={i === index ? "chip chip-active" : "chip"} onClick={() => step(i - index)}>
        <span className="truncate">{item.title}</span>
      </button>)}
      {more}
    </div>
  </section>;
}
