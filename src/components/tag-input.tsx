"use client";

import { useState, type KeyboardEvent } from "react";
import { CloseIcon } from "@/components/icons";
import { cn } from "@/lib/utils";

export type TagInputProps = {
  tags: string[];
  onChange: (tags: string[]) => void;
  suggestions?: string[];
  maxTags?: number;
  maxLength?: number;
  disabled?: boolean;
  id?: string;
  ariaLabel?: string;
  placeholder?: string;
  hint?: string;
  showAddButton?: boolean;
  commitOnBlur?: boolean;
  onDraftChange?: (draft: string) => void;
  className?: string;
};

export function TagInput({
  tags,
  onChange,
  suggestions = [],
  maxTags = 8,
  maxLength = 20,
  disabled = false,
  id,
  ariaLabel,
  placeholder = "输入后按回车添加",
  hint,
  showAddButton = false,
  commitOnBlur = false,
  onDraftChange,
  className,
}: TagInputProps) {
  const [draft, setDraft] = useState("");
  const limitReached = tags.length >= maxTags;
  const query = draft.trim().toLowerCase();

  function updateDraft(next: string) {
    setDraft(next);
    onDraftChange?.(next);
  }

  function addTag(raw: string) {
    if (disabled || limitReached) return;
    const value = raw.trim().slice(0, maxLength);
    if (!value) return;
    if (!tags.includes(value)) {
      onChange([...tags, value]);
    }
    updateDraft("");
  }

  function removeTag(tag: string) {
    if (disabled) return;
    onChange(tags.filter((item) => item !== tag));
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    // 中文输入法组字期间的 Enter / 逗号不触发添加
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Enter" || event.key === "," || event.key === "，") {
      event.preventDefault();
      addTag(draft);
      return;
    }
    if (event.key === "Backspace" && !draft && tags.length > 0 && !disabled) {
      onChange(tags.slice(0, -1));
    }
  }

  const visibleSuggestions = suggestions
    .filter((item) => !tags.includes(item) && (!query || item.toLowerCase().includes(query)))
    .slice(0, 8);

  const inputBox = (
    <div className="pc-tag-input-box min-w-0 flex-1">
      {tags.map((tag) => (
        <span key={tag} className="pc-tag pc-tag--removable" title={tag}>
          <span className="pc-tag-hash" aria-hidden>
            #
          </span>
          <span className="pc-tag-label">{tag}</span>
          <button
            type="button"
            disabled={disabled}
            aria-label={`移除标签 ${tag}`}
            onClick={() => removeTag(tag)}
            className="pc-tag-remove"
          >
            <CloseIcon size={11} />
          </button>
        </span>
      ))}
      <input
        id={id}
        aria-label={ariaLabel}
        value={draft}
        maxLength={maxLength}
        disabled={disabled || limitReached}
        placeholder={limitReached ? `已达 ${maxTags} 个上限` : placeholder}
        onChange={(event) => updateDraft(event.target.value)}
        onKeyDown={handleKeyDown}
        className="pc-tag-input-field"
      />
    </div>
  );

  return (
    <div
      className={cn("min-w-0", className)}
      onBlur={event => {
        if (event.currentTarget.contains(event.relatedTarget)) return;
        if (commitOnBlur && draft.trim()) addTag(draft);
      }}
    >
      {showAddButton ? (
        <div className="flex items-start gap-2">
          {inputBox}
          <button
            type="button"
            className="btn btn-secondary shrink-0"
            disabled={disabled || limitReached || !draft.trim()}
            onMouseDown={event => event.preventDefault()}
            onClick={() => addTag(draft)}
          >
            添加
          </button>
        </div>
      ) : (
        inputBox
      )}

      {hint && <p className="mt-1.5 text-[11px] text-muted">{hint}</p>}

      {!limitReached && visibleSuggestions.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {visibleSuggestions.map((item) => (
            <button
              key={item}
              type="button"
              disabled={disabled}
              onMouseDown={event => event.preventDefault()}
              onClick={() => addTag(item)}
              className="pc-tag pc-tag--suggestion"
              title={item}
            >
              <span aria-hidden className="opacity-55">
                +
              </span>
              <span className="pc-tag-label">{item}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
