"use client";

import { useRef, useState } from "react";

export type MemoTagSuggestion = { name: string; count: number };

export function MemoTagPicker({
  tags,
  suggestions,
  onChange,
  onTagCreated,
  disabled = false,
}: {
  tags: string[];
  suggestions: MemoTagSuggestion[];
  onChange: (tags: string[]) => void;
  onTagCreated?: (tag: string) => void;
  disabled?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState("");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const tagLimitReached = tags.length >= 8;

  function addTag(value: string) {
    const tag = value.trim();
    if (!tag || tag.length > 20 || tagLimitReached) return;

    setDraft("");
    if (!tags.includes(tag)) {
      onChange([...tags, tag]);
      if (!suggestions.some((suggestion) => suggestion.name === tag)) {
        onTagCreated?.(tag);
      }
    }
    setExpanded(false);
    triggerRef.current?.focus();
  }

  const visibleSuggestions = suggestions
    .filter(
      (suggestion) =>
        !tags.includes(suggestion.name) &&
        (!draft.trim() || suggestion.name.includes(draft.trim())),
    )
    .slice(0, 8);

  return (
    <div
      className="flex flex-wrap items-center gap-1.5"
      role="group"
      aria-label="随记标签"
      onBlur={(event) => {
        const nextTarget = event.relatedTarget;
        if (!(nextTarget instanceof Node) || !event.currentTarget.contains(nextTarget)) {
          setExpanded(false);
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className="btn btn-secondary btn-sm h-7 px-2 text-[11px]"
        aria-expanded={expanded}
        onClick={() => setExpanded((current) => !current)}
        disabled={disabled}
      >
        + 标签
      </button>
      {tags.map((tag) => (
        <span
          key={tag}
          className="chip inline-flex h-7 items-center gap-1 px-2.5 font-mono text-[11px]"
        >
          {tag}
          <button
            type="button"
            aria-label={`移除标签 ${tag}`}
            className="text-muted transition-colors hover:text-ink"
            disabled={disabled}
            onClick={() => onChange(tags.filter((current) => current !== tag))}
          >
            ×
          </button>
        </span>
      ))}
      {expanded && (
        <div className="w-full basis-full">
          <input
            autoFocus
            autoComplete="off"
            aria-label="添加随记标签"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "Enter" || event.key === ",") {
                event.preventDefault();
                addTag(draft);
              }
            }}
            maxLength={20}
            placeholder={tagLimitReached ? "已达上限" : "输入后回车添加"}
            disabled={disabled || tagLimitReached}
            className="field h-9"
          />
          {visibleSuggestions.length > 0 && !tagLimitReached && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {visibleSuggestions.map(({ name }) => (
                <button
                  key={name}
                  type="button"
                  className="chip h-7 px-2.5 font-mono text-[11px]"
                  disabled={disabled}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => addTag(name)}
                >
                  + {name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
