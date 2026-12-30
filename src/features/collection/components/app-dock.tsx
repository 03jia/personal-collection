"use client";

import { startNavigationProgress } from "@/components/navigation-progress";

import { useMemosInbox } from "@/features/memos/components/memos-inbox-store";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { GlobeIcon, NotebookPenIcon, SparklesIcon, UserIcon } from "@/components/icons";
import { UserAvatar } from "@/features/settings/components/user-avatar";
import { cn } from "@/lib/utils";
import { scheduleDockPrefetch, type DockDestination } from "./dock-prefetch";

export type { DockDestination } from "./dock-prefetch";
export type DockAvatar = { name?: string | null; email?: string; avatarUrl?: string | null };

const destinations = [
  { key: "site", href: "/sites", label: "网站", Icon: GlobeIcon },
  { key: "ai", href: "/ai/skills", label: "AI", Icon: SparklesIcon },
  { key: "memos", href: "/memos", label: "随记", Icon: NotebookPenIcon },
  { key: "me", href: "/me", label: "我的", Icon: UserIcon },
] as const;

/**
 * 底部悬浮 Dock：切换类型 ｜ 唯一主操作。桌面与手机共用。
 * 切换类型是路由跳转，每页各自挂载 Dock，选中态用纯 CSS；主操作由页面传入，
 * 「我的」页不传，因此不加载 motion 与主操作代码（布局重构需求 §3.2）。
 */
export function AppDock({ active, userId, memosInbox: fallback, primary, avatar }: {
  userId?: string;
  active: DockDestination;
  memosInbox?: number;
  primary?: React.ReactNode;
  avatar?: DockAvatar;
}) {
  const memosInbox = useMemosInbox(userId, fallback);
  return (
    <footer className="app-dock-wrap">
      <div className="app-dock">
        <DockLinks
          key={JSON.stringify([userId, active])}
          active={active}
          userId={userId}
          memosInbox={memosInbox}
          avatar={avatar}
        />
        {primary && <span className="dock-divider" aria-hidden />}
        {primary}
      </div>
    </footer>
  );
}

function DockLinks({ active, userId, memosInbox, avatar }: {
  active: DockDestination;
  userId?: string;
  memosInbox?: number;
  avatar?: DockAvatar;
}) {
  const [warmed, setWarmed] = useState(() => new Set<DockDestination>());
  const scheduler = useRef<ReturnType<typeof scheduleDockPrefetch> | null>(null);
  useEffect(() => {
    const queue = scheduleDockPrefetch(active, userId, setWarmed);
    scheduler.current = queue;
    return () => {
      scheduler.current = null;
      queue.dispose();
    };
  }, [active, userId]);
  const pathname = usePathname();
  const query = useSearchParams()?.toString() ?? "";

  return (
    <nav aria-label="主导航" className="dock-nav">
      {destinations.map(({ key, href, label, Icon }) => {
        const current = key === active;
        const intent = current ? undefined : () => scheduler.current?.warm(key);
        return (
          <Link
            key={key}
            // 再次点击当前类型时保留完整筛选（沿用原手机底栏行为）。
            href={current ? `${pathname}${query ? `?${query}` : ""}` : href}
            prefetch={!current && warmed.has(key)}
            onNavigate={current ? undefined : startNavigationProgress}
            onMouseEnter={intent}
            onPointerDown={intent}
            onFocus={intent}
            aria-label={label}
            aria-current={current ? "page" : undefined}
            data-kind={key}
            className={cn("dock-link", current && "is-active")}
          >
            {current && <span className="dock-pill" aria-hidden />}
            {key === "me" && avatar ? (
              <>
                <UserAvatar
                  userId={userId}
                  name={avatar.name}
                  email={avatar.email ?? ""}
                  avatarUrl={avatar.avatarUrl}
                  size={20}
                  className={cn("dock-avatar md:hidden", current && "is-active")}
                />
                <Icon size={17} className="hidden md:block" />
              </>
            ) : (
              <Icon size={17} />
            )}
            <span className="dock-label">{label}</span>
            {key === "memos" && (memosInbox ?? 0) > 0 && (
              <span className="dock-badge">{memosInbox}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
