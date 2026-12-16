"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  CheckIcon,
  CloseIcon,
  CornerDownLeftIcon,
  PlusIcon,
  SearchIcon,
  TagPlusIcon,
} from "@/components/icons";
import { cn } from "@/lib/utils";

export type MemoTagSuggestion = { name: string; count: number };

export type MemoTagStorageStatus = "saved" | "restored" | "unavailable" | null;

export function MemoTagPicker({
  tags,
  suggestions,
  onChange,
  onTagCreated,
  disabled = false,
  draftHintId,
  storageStatus,
  open,
  onOpenChange,
}: {
  tags: string[];
  suggestions: MemoTagSuggestion[];
  onChange: (tags: string[]) => void;
  onTagCreated?: (tag: string) => void;
  disabled?: boolean;
  draftHintId?: string;
  storageStatus?: MemoTagStorageStatus;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [internalExpanded, setInternalExpanded] = useState(false);
  const [draft, setDraft] = useState("");
  const expanded = open ?? internalExpanded;
  const setExpanded = (next: boolean) => {
    if (open === undefined) setInternalExpanded(next);
    onOpenChange?.(next);
  };
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const tagLimitReached = tags.length >= 8;
  const query = draft.trim();

  useEffect(() => {
    if (!expanded) setDraft("");
  }, [expanded]);

  function closePicker() {
    setExpanded(false);
  }

  function addTag(value: string) {
    const tag = value.trim();
    if (!tag || tag.length > 20 || tagLimitReached || tags.includes(tag))
      return;

    setDraft("");
    onChange([...tags, tag]);
    if (!suggestions.some((suggestion) => suggestion.name === tag)) {
      onTagCreated?.(tag);
    }
  }

  const visibleSuggestions = suggestions
    .filter((suggestion) => !query || suggestion.name.includes(query))
    .slice(0, 8);

  return (
    <div className="memo-tag-picker" role="group" aria-label="随记标签"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) closePicker();
      }}>
      <div className="memo-tag-picker-line">
        {tags.map((tag) => (
          <span key={tag} className="pc-tag pc-tag--removable memo-selected-tag" title={tag}>
            <span className="pc-tag-hash" aria-hidden>#</span>
            <span className="pc-tag-label">{tag}</span>
            <button
              type="button"
              className="pc-tag-remove"
              aria-label={`移除标签 ${tag}`}
              disabled={disabled}
              onClick={() => onChange(tags.filter((current) => current !== tag))}
            >
              <CloseIcon size={11} />
            </button>
          </span>
        ))}
        <button
          ref={triggerRef}
          type="button"
          className={cn("memo-tag-trigger", expanded && "is-open")}
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={() => (expanded ? closePicker() : setExpanded(true))}
          disabled={disabled}
        >
          <TagPlusIcon size={14} />
          添加标签
        </button>

        <p
          id={draftHintId}
          role="status"
          className="memo-capture-hint memo-draft-hint"
        >
          {storageStatus === "restored"
            ? "已恢复此设备上的草稿，退出登录会清除"
            : storageStatus === "saved"
              ? "草稿将自动保存于此设备，退出登录会清除"
              : storageStatus === "unavailable"
                ? "本机草稿暂不可用，请先保存随记，避免刷新后丢失"
                : "草稿仅保存在此设备，退出登录会清除"}
        </p>
      </div>

      <div
        id={panelId}
        className={cn("memo-tag-panel", expanded && "is-open")}
        role="region"
        aria-label="选择随记标签"
        aria-hidden={!expanded}
        inert={!expanded}
      >
        <div className="memo-tag-panel-inner">
          <div className="memo-tag-panel-content">
            <div className="memo-tag-panel-heading">
              <span>为这条随记选标签</span>
              <span className="memo-tag-count">已选 {tags.length} / 8</span>
            </div>
            <div className="memo-tag-search">
              <SearchIcon size={15} />
              <input
                autoComplete="off"
                aria-label="添加随记标签"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing) return;
                  if (
                    event.key === "Enter" ||
                    event.key === "," ||
                    event.key === "，"
                  ) {
                    event.preventDefault();
                    addTag(draft);
                  }
                }}
                maxLength={20}
                placeholder={
                  tagLimitReached
                    ? "查找已选标签，或先移除一个"
                    : "查找或创建标签"
                }
                disabled={disabled}
                aria-describedby={`${panelId}-hint`}
              />
              <span className="memo-tag-key-hint text-xs whitespace-nowrap">Enter 创建</span>
              <CornerDownLeftIcon size={15} className="memo-tag-key-hint" />
            </div>
            {visibleSuggestions.length > 0 && (
              <div className="memo-tag-options">
                {visibleSuggestions.map(({ name, count }) => (
                  <button
                    key={name}
                    type="button"
                    className={cn(
                      "memo-tag-option",
                      tags.includes(name) && "is-selected",
                    )}
                    aria-label={`选择标签 ${name}`}
                    aria-pressed={tags.includes(name)}
                    title={name}
                    disabled={
                      disabled || (tagLimitReached && !tags.includes(name))
                    }
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() =>
                      tags.includes(name)
                        ? onChange(tags.filter((tag) => tag !== name))
                        : addTag(name)
                    }
                  >
                    {tags.includes(name) ? (
                      <CheckIcon size={14} />
                    ) : (
                      <PlusIcon size={14} />
                    )}
                    <span className="memo-tag-name">
                      <span className="pc-tag-hash mr-0.5" aria-hidden>#</span>
                      {name}
                    </span>
                    <span className="memo-tag-count">{count}</span>
                  </button>
                ))}
              </div>
            )}
            {query &&
              !tags.includes(query) &&
              !suggestions.some(({ name }) => name === query) && (
                <button
                  type="button"
                  className="memo-tag-create"
                  aria-label={`创建标签 ${query}`}
                  disabled={disabled || tagLimitReached}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => addTag(query)}
                >
                  <PlusIcon size={14} />
                  <span>创建「{query}」</span>
                </button>
              )}
            <div className="memo-tag-panel-footer">
              <p id={`${panelId}-hint`} className="memo-tag-hint" role="status">
                {tagLimitReached
                  ? "已选满 8 个，移除一个后可继续添加。"
                  : tags.includes(query)
                    ? "这个标签已经选好了。"
                    : !suggestions.length && !query
                      ? "输入标签名，回车即可创建。"
                      : null}
              </p>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                aria-label="完成标签选择"
                disabled={disabled}
                onClick={() => {
                  closePicker();
                  triggerRef.current?.focus();
                }}
              >
                完成
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
