"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { GlobeIcon, NotebookPenIcon, ToolCaseIcon, UserIcon } from "@/components/icons";
import { cn } from "@/lib/utils";

const destinations = [
  { active: "site", href: "/sites", label: "网站", Icon: GlobeIcon },
  { active: "skill", href: "/skills", label: "Skill", Icon: ToolCaseIcon },
  { active: "memos", href: "/memos", label: "随记", Icon: NotebookPenIcon },
  { active: "me", href: "/me", label: "我的", Icon: UserIcon },
] as const;

export function MobileBottomNav({ active, memosInbox }: {
  active: "site" | "skill" | "memos" | "me";
  memosInbox?: number;
}) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  return (
    <nav aria-label="手机主导航" className="mobile-bottom-nav md:hidden">
      {destinations.map(({ active: item, href, label, Icon }) => (
        <Link key={item} href={item === active ? `${pathname}${search ? `?${search}` : ""}` : href}
          aria-label={label} aria-current={item === active ? "page" : undefined}
          className={cn("mobile-nav-item", item === active && "is-active")}>
          <span className="flex items-center gap-1"><Icon size={20} />
            {item === "memos" && (memosInbox ?? 0) > 0 && <span className="font-mono text-xs tabular-nums">{memosInbox}</span>}
          </span>
          <span>{label}</span>
        </Link>
      ))}
    </nav>
  );
}
