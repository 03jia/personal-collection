"use client";

import { useId } from "react";
import { TagInput } from "@/components/tag-input";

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
  id,
  onDraftChange,
}: {
  tags: string[];
  suggestions: MemoTagSuggestion[];
  onChange: (tags: string[]) => void;
  onTagCreated?: (tag: string) => void;
  disabled?: boolean;
  draftHintId?: string;
  storageStatus?: MemoTagStorageStatus;
  id?: string;
  onDraftChange?: (draft: string) => void;
}) {
  const generatedId = useId();
  const inputId = id ?? generatedId;

  function handleChange(next: string[]) {
    const added = next.filter((tag) => !tags.includes(tag));
    onChange(next);
    for (const tag of added) {
      if (!suggestions.some((suggestion) => suggestion.name === tag)) {
        onTagCreated?.(tag);
      }
    }
  }

  return (
    <div className="memo-tag-picker" role="group" aria-label="随记标签">
      <TagInput
        id={inputId}
        ariaLabel="添加随记标签"
        tags={tags}
        onChange={handleChange}
        suggestions={suggestions.map((item) => item.name)}
        disabled={disabled}
        showAddButton
        placeholder="按回车添加，最多 8 个"
        onDraftChange={onDraftChange}
      />
      {(draftHintId || storageStatus !== undefined) && (
        <p
          id={draftHintId}
          role="status"
          className="memo-capture-hint memo-draft-hint mt-2"
        >
          {storageStatus === "restored"
            ? "已恢复此设备上的草稿，退出登录会清除"
            : storageStatus === "saved"
              ? "草稿将自动保存于此设备，退出登录会清除"
              : storageStatus === "unavailable"
                ? "本机草稿暂不可用，请先保存随记，避免刷新后丢失"
                : "草稿仅保存在此设备，退出登录会清除"}
        </p>
      )}
    </div>
  );
}
