"use client";

import { SearchIcon } from "@/components/icons";

type Props = {
  value: string;
  appliedValue: string;
  total: number;
  onChange: (value: string) => void;
  onSearch: () => void;
  placeholder: string;
  ariaLabel: string;
  ref?: React.Ref<HTMLInputElement>;
};

/** 输入过程中不发请求；回车或点击框内放大镜才提交。 */
export function CommandSearch({
  value,
  appliedValue,
  total,
  onChange,
  onSearch,
  placeholder,
  ariaLabel,
  ref,
}: Props) {
  const applied = appliedValue.trim();
  const pending = value.trim() !== applied;
  const hint = pending ? "回车搜索" : applied ? `${total} 条结果` : "输入关键词，回车搜索";

  return (
    <form
      role="search"
      className="command-search"
      onSubmit={(event) => {
        event.preventDefault();
        onSearch();
      }}
    >
      <button
        type="submit"
        aria-label="搜索"
        className="shrink-0 text-muted transition-colors hover:text-ink"
      >
        <SearchIcon size={20} />
      </button>
      <input
        ref={ref}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.preventDefault();
          onChange("");
          event.currentTarget.blur();
        }}
        placeholder={placeholder}
        aria-label={ariaLabel}
      />
      <span className="command-hint hidden sm:inline">
        {value.trim() ? (
          hint
        ) : (
          <kbd className="rounded border border-border px-1.5 font-mono text-[11px] text-muted">
            /
          </kbd>
        )}
      </span>
    </form>
  );
}
