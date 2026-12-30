import Link from "next/link";
import { cn } from "@/lib/utils";

export function Brand({
  href = "/",
  title = "收藏夹",
  subtitle,
  className,
  onClick,
  compact = false,
}: {
  href?: string | null;
  title?: string;
  subtitle?: string;
  className?: string;
  onClick?: () => void;
  compact?: boolean;
}) {
  const content = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/icon.svg"
        alt=""
        width={38}
        height={38}
        className="size-[34px] shrink-0 rounded-[10px] shadow-[0_2px_10px_-4px_rgb(28_25_23/0.45)] transition-transform duration-300 group-hover:-rotate-3 group-hover:scale-105"
      />
      {!compact && (
        <span className="brand-text min-w-0">
          <span className="brand-title block truncate text-[15px] font-semibold tracking-[-0.015em]">
            {title}
          </span>
          {subtitle && (
            <span className="brand-subtitle truncate font-mono text-[10px] tracking-[0.12em] text-muted">
              {subtitle}
            </span>
          )}
        </span>
      )}
    </>
  );

  const classNameMerged = cn("group flex items-center gap-2.5", className);

  if (!href) {
    return <div className={classNameMerged}>{content}</div>;
  }

  return (
    <Link href={href} prefetch={false} onClick={onClick} className={classNameMerged} aria-label="收藏夹首页">
      {content}
    </Link>
  );
}
