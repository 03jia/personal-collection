"use client";

import { useId } from "react";
import { SparklesIcon } from "@/components/icons";
import { cn } from "@/lib/utils";

export function NoteField({
  value,
  onChange,
  onGenerate,
  generating,
  disabled = false,
  placeholder,
  hint,
}: {
  value: string;
  onChange: (value: string) => void;
  onGenerate: () => void;
  generating: boolean;
  disabled?: boolean;
  placeholder?: string;
  hint?: string;
}) {
  const id = useId();

  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <label className="form-label" htmlFor={id}>
          备注
        </label>
        <span className="text-[11px] text-muted">可拖动拉伸 · 最多 2000 字</span>
      </div>
      <div className="relative">
        <textarea
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          rows={4}
          maxLength={2000}
          disabled={disabled}
          readOnly={generating}
          aria-busy={generating}
          placeholder={placeholder}
          className={cn(
            "field h-auto min-h-[8rem] max-h-[45vh] resize-y py-3 pr-11 leading-relaxed",
          )}
        />
        <button
          type="button"
          onClick={onGenerate}
          disabled={disabled || generating}
          aria-label="AI 生成备注"
          title="AI 生成备注"
          className="icon-button absolute bottom-2 right-2 text-muted hover:text-ink disabled:opacity-45"
        >
          <SparklesIcon
            size={15}
            className={cn(generating && "animate-pulse")}
          />
        </button>
      </div>
      <p className="mt-1.5 text-[11px] text-muted">
        {generating ? "正在生成备注…" : (hint ?? "点击右下角图标，让 AI 提炼功能；结果只填入本框，不会自动保存。")}
      </p>
    </div>
  );
}
