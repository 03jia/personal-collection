"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowUpRightIcon,
  HardDriveIcon,
  ShieldIcon,
  SparklesIcon,
  UserIcon,
} from "@/components/icons";
import { Brand } from "@/components/brand";
import { lazyDialog } from "@/components/lazy-dialog";
import { Topbar } from "@/components/topbar";
import { DemoBanner } from "@/features/auth/components/demo-banner";
import { SessionBoundary } from "@/features/auth/components/session-boundary";
import { AppDock } from "@/features/collection/components/app-dock";
import { LogoutButton } from "@/features/collection/components/logout-button";
import { PwaInstallSection } from "@/features/pwa/pwa-install-section";
import { UserAvatar } from "@/features/settings/components/user-avatar";
import { getThemePreference, setThemePreference, type ThemePreference } from "@/lib/theme";
import type { PublicSettings } from "../types";

export type AccountStats = {
  sites: number;
  skills: number;
  prompts: number;
  terms?: number;
  memos: number;
  memosInbox: number;
};

const SettingsDialog = lazyDialog(() =>
  import("@/features/settings/components/settings-dialog").then((m) => m.SettingsDialog),
);

const settingsCards = [
  {
    key: "profile",
    label: "个人资料",
    description: "修改显示名称和头像",
    Icon: UserIcon,
  },
  {
    key: "ai",
    label: "AI 设置",
    description: "DeepSeek 密钥、模型与自定义 Prompt",
    Icon: SparklesIcon,
  },
  {
    key: "security",
    label: "账号安全",
    description: "修改登录密码与账号保护",
    Icon: ShieldIcon,
  },
  {
    key: "data",
    label: "数据与备份",
    description: "导出 JSON 完整备份与浏览器书签",
    Icon: HardDriveIcon,
  },
] as const;

const themes: [ThemePreference, string][] = [
  ["system", "跟随系统"],
  ["light", "浅色"],
  ["dark", "深色"],
];

export function AccountView({
  userId,
  email,
  settings,
  memosInbox,
  stats,
  isDemo = false,
}: {
  userId: string;
  email: string;
  settings: PublicSettings;
  memosInbox: number;
  stats?: AccountStats;
  isDemo?: boolean;
}) {
  const [theme, setTheme] = useState<ThemePreference>("system");
  const [tab, setTab] = useState<(typeof settingsCards)[number]["key"] | null>(null);
  useEffect(() => setTheme(getThemePreference()), []);

  const resolvedStats: AccountStats = stats ?? {
    sites: 0,
    skills: 0,
    prompts: 0,
    terms: 0,
    memos: 0,
    memosInbox,
  };

  const libraryOverview = [
    { href: "/sites", label: "网站", count: resolvedStats.sites, kind: "site" },
    { href: "/ai/skills", label: "Skills", count: resolvedStats.skills, kind: "skill" },
    { href: "/ai/prompts", label: "Prompts", count: resolvedStats.prompts, kind: "skill" },
    { href: "/ai/terms", label: "术语", count: resolvedStats.terms ?? 0, kind: "term" },
    {
      href: "/memos",
      label: "随记",
      count: resolvedStats.memos,
      kind: "memo",
      extra: resolvedStats.memosInbox > 0 ? `${resolvedStats.memosInbox} 待办` : null,
    },
  ] as const;

  return (
    <SessionBoundary userId={userId}>
    <div className="app-bg app-shell min-h-screen">
      <Topbar>
        <div className="topbar-inner">
          <Brand href="/" title="我的" subtitle="PRIVATE LIBRARY" className="min-w-0" />
        </div>
      </Topbar>
      <main id="main" className="account-page page-content mx-auto w-full max-w-3xl">
        {isDemo && <DemoBanner userId={userId} />}
        <h1 className="font-display text-4xl">我的</h1>

        <section className="account-card account-profile-card mt-5" aria-label="个人资料">
          <span aria-hidden className="account-profile-ribbon" />
          <div className="account-profile-head">
            <UserAvatar
              userId={userId}
              name={settings.displayName}
              email={email}
              avatarUrl={settings.avatarUrl}
              size={60}
            />
            <div className="min-w-0 flex-1">
              <p className="account-profile-kicker">PRIVATE LIBRARY</p>
              <h2 className="account-profile-name font-display">
                {settings.displayName || email}
              </h2>
              <p className="account-profile-email font-mono">{email}</p>
            </div>
            <button
              type="button"
              className="btn btn-secondary account-edit-btn"
              onClick={() => setTab("profile")}
            >
              编辑资料
            </button>
          </div>

          <div className="account-stats-grid" aria-label="收藏库概览">
            {libraryOverview.map((item) => (
              <Link key={item.href} href={item.href} prefetch={false} className="account-stat-link">
                <span className="account-stat-label-row">
                  <span aria-hidden className="account-stat-dot" data-kind={item.kind} />
                  <span className="account-stat-label">{item.label}</span>
                </span>
                <span className="account-stat-value-row">
                  <span className="account-stat-value">{item.count}</span>
                  {"extra" in item && item.extra && (
                    <span className="account-stat-extra">{item.extra}</span>
                  )}
                </span>
              </Link>
            ))}
          </div>
        </section>

        <section className="account-section" aria-labelledby="account-settings-heading">
          <h2 id="account-settings-heading" className="section-label">账号与配置</h2>
          <div className="account-settings-grid">
            {settingsCards.map(({ key, label, description, Icon }) => (
              <button
                key={key}
                type="button"
                className="account-setting-card"
                aria-label={label}
                onClick={() => setTab(key)}
              >
                <span aria-hidden className="account-setting-icon">
                  <Icon size={16} />
                </span>
                <span className="account-setting-body">
                  <span className="account-setting-title">{label}</span>
                  <span className="account-setting-desc">{description}</span>
                </span>
                <ArrowUpRightIcon size={16} className="account-setting-arrow" />
              </button>
            ))}
          </div>
        </section>

        <section className="account-section" aria-labelledby="account-pref-heading">
          <h2 id="account-pref-heading" className="section-label">外观与本机</h2>
          <div className="account-pref-grid">
            <section className="account-card account-theme-card" aria-label="外观">
              <div className="account-card-head">
                <h3 className="account-card-title">外观主题</h3>
                <span className="account-pref-badge">仅本机生效</span>
              </div>
              <div className="account-theme-options" role="group" aria-label="外观">
                {themes.map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className="account-theme-option"
                    aria-pressed={theme === value}
                    data-active={theme === value}
                    onClick={() => {
                      setThemePreference(value);
                      setTheme(value);
                    }}
                  >
                    <span aria-hidden className="account-theme-swatch" data-mode={value} />
                    <span className="account-theme-label">{label}</span>
                  </button>
                ))}
              </div>
              <p className="account-card-note">外观偏好只保存在此设备。</p>
            </section>
            <PwaInstallSection variant="card" />
          </div>
        </section>

        <section className="account-card account-session-bar" aria-label="当前设备会话">
          <div className="account-session-info">
            <h2 className="account-session-title">当前设备会话</h2>
            <p className="account-session-desc">
              {isDemo
                ? "当前为只读演示会话，退出后将返回登录页。"
                : "退出前会自动检查未同步随记；本机待同步记录会保留。"}
            </p>
          </div>
          <LogoutButton userId={userId} variant="text" className="account-logout-btn" skipLocalCheck={isDemo} />
        </section>

        {tab && (
          <SettingsDialog
            userId={userId}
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
      <AppDock
        userId={userId}
        active="me"
        memosInbox={memosInbox}
        avatar={{
          name: settings.displayName,
          email,
          avatarUrl: settings.avatarUrl,
        }}
      />
    </div>
    </SessionBoundary>
  );
}
