"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRightIcon } from "@/components/icons";
import { lazyDialog } from "@/components/lazy-dialog";
import { Topbar } from "@/components/topbar";
import { MobileBottomNav } from "@/features/collection/components/mobile-bottom-nav";
import { LogoutButton } from "@/features/collection/components/logout-button";
import { PwaInstallSection } from "@/features/pwa/pwa-install-section";
import { UserAvatar } from "@/features/settings/components/user-avatar";
import { getThemePreference, setThemePreference, type ThemePreference } from "@/lib/theme";
import type { PublicSettings } from "../types";

const SettingsDialog = lazyDialog(() =>
  import("@/features/settings/components/settings-dialog").then((m) => m.SettingsDialog),
);

const tabs = [
  ["个人资料", "profile"],
  ["AI 设置", "ai"],
  ["账号安全", "security"],
  ["数据与备份", "data"],
] as const;
const themes: [ThemePreference, string][] = [
  ["system", "跟随系统"],
  ["light", "浅色"],
  ["dark", "深色"],
];

export function AccountView({ email, settings, memosInbox }: {
  email: string;
  settings: PublicSettings;
  memosInbox: number;
}) {
  const [theme, setTheme] = useState<ThemePreference>("system");
  const [tab, setTab] = useState<(typeof tabs)[number][1] | null>(null);
  useEffect(() => setTheme(getThemePreference()), []);

  return (
    <div className="app-bg mobile-app-shell min-h-screen">
      <Topbar>
        <div className="topbar-inner">
          <Link href="/sites" aria-label="返回网站" className="flex min-h-11 items-center text-sm text-muted">
            ← <span className="ml-1 hidden sm:inline">网站</span>
          </Link>
          <span className="flex-1 text-center font-medium">我的</span>
          <span className="w-11" aria-hidden />
        </div>
      </Topbar>
      <main id="main" className="account-page page-content mx-auto w-full max-w-3xl">
        <h1 className="font-display text-4xl">我的</h1>
        <section
          className="account-profile mt-6 flex min-w-0 items-center gap-4 border-b border-border pb-6"
          aria-label="个人资料"
        >
          <UserAvatar name={settings.displayName} email={email} avatarUrl={settings.avatarUrl} size={56} />
          <div className="min-w-0">
            <h2 className="truncate text-lg font-medium">{settings.displayName || email}</h2>
            <p className="mt-1 break-all text-sm text-muted">{email}</p>
          </div>
        </section>
        <section className="account-settings mt-4" aria-label="设置">
          {tabs.map(([label, initialTab]) => (
            <button
              key={initialTab}
              type="button"
              className="account-row"
              onClick={() => setTab(initialTab)}
            >
              <span>{label}</span><ArrowUpRightIcon size={16} />
            </button>
          ))}
        </section>
        <section className="account-theme mt-5 border-t border-border pt-5" aria-label="外观">
          <h2 className="text-sm font-medium">外观</h2>
          <div className="segmented mt-2" role="group" aria-label="外观">
            {themes.map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={theme === value}
                data-active={theme === value}
                onClick={() => { setThemePreference(value); setTheme(value); }}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-muted">外观偏好只保存在此设备。</p>
        </section>
        <PwaInstallSection />
        <div className="mt-6 border-t border-border pt-5">
          <LogoutButton variant="text" />
        </div>
        {tab && (
          <SettingsDialog
            email={email}
            settings={settings}
            initialTab={tab}
            onClose={() => {
              setTab(null);
              // The dialog edits the same local preference; re-read it so the page buttons stay in sync.
              setTheme(getThemePreference());
            }}
          />
        )}
      </main>
      <MobileBottomNav active="me" memosInbox={memosInbox} />
    </div>
  );
}
