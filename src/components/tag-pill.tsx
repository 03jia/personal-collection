"use client";

import type { AriaRole } from "react";
import { cn } from "@/lib/utils";

export type TagPillVariant = "filter" | "meta" | "detail";

export type TagPillProps = {
  variant: TagPillVariant;
  label: string;
  count?: number;
  active?: boolean;
  onClick?: () => void;
  disabled?: boolean;
  ariaLabel?: string;
  ariaCurrent?: "true" | "page" | boolean;
  title?: string;
  role?: AriaRole;
  className?: string;
};

export function TagPill({
  variant,
  label,
  count,
  active,
  onClick,
  disabled,
  ariaLabel,
  ariaCurrent,
  title,
  role,
  className,
}: TagPillProps) {
  const classes = cn(
    "pc-tag",
    `pc-tag--${variant}`,
    active && "is-active",
    className,
  );
  const content = (
    <>
      <span className="pc-tag-hash" aria-hidden>
        #
      </span>
      <span className="pc-tag-label">{label}</span>
      {count !== undefined && <span className="pc-tag-count">{count}</span>}
    </>
  );

  if (!onClick) {
    return (
      <span
        className={classes}
        title={title ?? label}
        data-active={active ? "" : undefined}
        role={role}
      >
        {content}
      </span>
    );
  }

  return (
    <button
      type="button"
      className={classes}
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      aria-pressed={role === "menuitem" ? undefined : active}
      aria-current={ariaCurrent}
      data-active={active ? "" : undefined}
      title={title ?? label}
      role={role}
    >
      {content}
    </button>
  );
}
