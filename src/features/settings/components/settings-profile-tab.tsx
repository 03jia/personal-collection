"use client";

import type { ThemePreference } from "@/lib/theme";
import { PwaInstallSection } from "@/features/pwa/pwa-install-section";
import { FIELD, LABEL } from "./settings-fields";
import { UserAvatar } from "./user-avatar";

const THEME_OPTIONS = [
  ["system", "跟随系统"],
  ["light", "浅色"],
  ["dark", "深色"],
] as const;

type Props = {
  email: string;
  displayName: string;
  setDisplayName: (value: string) => void;
  avatarUrl: string;
  setAvatarUrl: (value: string) => void;
  savingProfile: boolean;
  handleSaveProfile: () => Promise<void>;
  theme: ThemePreference;
  setTheme: (theme: ThemePreference) => void;
  setThemePreference: (theme: ThemePreference) => void;
};

export function SettingsProfileTab({
  email,
  displayName,
  setDisplayName,
  avatarUrl,
  setAvatarUrl,
  savingProfile,
  handleSaveProfile,
  theme,
  setTheme,
  setThemePreference,
}: Props) {
  return (
    <div className="mt-5">
      <div className="flex items-center gap-4 rounded-[14px] border border-border bg-bg/45 px-4 py-3.5">
        <UserAvatar
          name={displayName}
          email={email}
          avatarUrl={avatarUrl.trim() || null}
          size={44}
        />
        <div className="min-w-0">
          <p className="truncate text-[13.5px] font-medium">
            {displayName.trim() || email}
          </p>
          <p className="mt-0.5 truncate font-mono text-[11px] text-muted">{email}</p>
        </div>
      </div>

      <div className="mt-4">
        <label className={LABEL} htmlFor="settings-display-name">
          显示名称
        </label>
        <input
          id="settings-display-name"
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
          maxLength={40}
          placeholder="留空则显示邮箱"
          className={FIELD}
        />
      </div>

      <div className="mt-4">
        <label className={LABEL} htmlFor="settings-avatar">
          头像链接
        </label>
        <input
          id="settings-avatar"
          value={avatarUrl}
          onChange={(event) => setAvatarUrl(event.target.value)}
          maxLength={500}
          placeholder="https://example.com/avatar.png"
          className={FIELD}
        />
        <p className="mt-1.5 text-[11.5px] text-muted">
          只保存图片地址，不上传文件；加载失败时显示首字母。
        </p>
      </div>

      <div className="mt-5 flex justify-end">
        <button
          type="button"
          onClick={() => void handleSaveProfile()}
          disabled={savingProfile}
          className="btn btn-primary disabled:opacity-50"
        >
          {savingProfile ? "保存中…" : "保存资料"}
        </button>
      </div>

      <div className="mt-6 border-t border-border pt-5">
        <p className={LABEL}>外观</p>
        <div className="segmented mt-2" role="group" aria-label="外观">
          {THEME_OPTIONS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={theme === key}
              data-active={theme === key}
              onClick={() => {
                setThemePreference(key);
                setTheme(key);
              }}
              className="px-3 text-[12.5px]"
            >
              {label}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-[11.5px] text-muted">
          跟随系统会随设备外观自动切换；选择只保存在本机。
        </p>
      </div>
      <PwaInstallSection />
    </div>
  );
}
