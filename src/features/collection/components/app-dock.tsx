"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import * as m from "motion/react-m";
import { GlobeIcon, NotebookPenIcon, ToolCaseIcon, UserIcon } from "@/components/icons";
import { PrimaryAction, type PrimaryActionConfig } from "@/components/primary-action";
import { springSnappy } from "@/lib/motion";
import { cn } from "@/lib/utils";

export type DockDestination = "site" | "skill" | "memos" | "me";

const destinations = [
  { key: "site", href: "/sites", label: "网站", Icon: GlobeIcon },
  { key: "skill", href: "/skills", label: "Skills", Icon: ToolCaseIcon },
  { key: "memos", href: "/memos", label: "随记", Icon: NotebookPenIcon },
  { key: "me", href: "/me", label: "我的", Icon: UserIcon },
] as const;

/**
 * 底部悬浮 Dock：切换类型 ｜ 唯一搜索框 ｜ 唯一主操作。桌面与手机共用。
 * 见 docs/features/redesign-layout/REQUIREMENTS.md §3.2。
 */
export function AppDock({ active, memosInbox, search, primary }: {
  active: DockDestination;
  memosInbox?: number;
  search?: React.ReactNode;
  primary?: PrimaryActionConfig;
}) {
  const pathname = usePathname();
  const query = useSearchParams()?.toString() ?? "";

  return (
    <div className="app-dock-wrap">
      <div className="app-dock">
        <nav aria-label="主导航" className="dock-nav">
          {destinations.map(({ key, href, label, Icon }) => {
            const current = key === active;
            return (
              <Link
                key={key}
                // 再次点击当前类型时保留完整筛选（沿用原手机底栏行为）。
                href={current ? `${pathname}${query ? `?${query}` : ""}` : href}
                prefetch={key === "site" || key === "skill" ? true : undefined}
                aria-label={label}
                aria-current={current ? "page" : undefined}
                data-kind={key}
                className={cn("dock-link", current && "is-active")}
              >
                {current && (
                  <m.span layoutId="dock-active" className="dock-pill" transition={springSnappy} aria-hidden />
                )}
                <Icon size={17} />
                <span className="dock-label">{label}</span>
                {key === "memos" && (memosInbox ?? 0) > 0 && (
                  <span className="dock-badge">{memosInbox}</span>
                )}
              </Link>
            );
          })}
        </nav>
        {(search || primary) && <span className="dock-divider" aria-hidden />}
        {search && <div className="dock-search">{search}</div>}
        {primary && <PrimaryAction {...primary} placement="top" />}
      </div>
    </div>
  );
}
