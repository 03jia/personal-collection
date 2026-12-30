"use client";

import { useRef } from "react";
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
  userId: string;
  email: string;
  displayName: string;
  setDisplayName: (value: string) => void;
  avatarUrl: string;
  onUploadAvatar: (file: File) => Promise<void>;
  onRemoveAvatar: () => void;
  uploadingAvatar: boolean;
  savingProfile: boolean;
  handleSaveProfile: () => Promise<void>;
  theme: ThemePreference;
  setTheme: (theme: ThemePreference) => void;
  setThemePreference: (theme: ThemePreference) => void;
};

export function SettingsProfileTab({
  userId,
  email,
  displayName,
  setDisplayName,
  avatarUrl,
  onUploadAvatar,
  onRemoveAvatar,
  uploadingAvatar,
  savingProfile,
  handleSaveProfile,
  theme,
  setTheme,
  setThemePreference,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const hasAvatar = Boolean(avatarUrl.trim());

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-border bg-bg/45 px-4 py-3.5">
        <div className="flex min-w-0 flex-1 items-center gap-3.5">
          <UserAvatar
            userId={userId}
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
        <div className="flex shrink-0 items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            aria-label="选择头像图片"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void onUploadAvatar(file);
            }}
          />
          <button
            type="button"
            disabled={uploadingAvatar || savingProfile}
            onClick={() => fileInputRef.current?.click()}
            className="btn btn-secondary btn-sm min-h-11 disabled:opacity-50"
          >
            {uploadingAvatar ? "上传中…" : "上传头像"}
          </button>
          {hasAvatar && (
            <button
              type="button"
              disabled={uploadingAvatar || savingProfile}
              onClick={onRemoveAvatar}
              className="btn btn-ghost btn-sm min-h-11 text-muted hover:text-ink disabled:opacity-50"
            >
              移除
            </button>
          )}
        </div>
      </div>
      <p className="mt-2 text-[11.5px] text-muted">
        支持 PNG、JPEG、WebP 或 GIF，自动裁切压缩至 128×128（≤ 32 KB）。上传后立即生效，移除需保存资料。
      </p>

      <div className="mt-4">
        <label className={LABEL} htmlFor="settings-display-name">
          显示名称
        </label>
        <input
          id="settings-display-name"
          disabled={savingProfile}
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
          maxLength={40}
          placeholder="留空则显示邮箱"
          className={FIELD}
        />
      </div>

      <div className="mt-5 flex justify-end">
        <button
          type="button"
          onClick={() => void handleSaveProfile()}
          disabled={savingProfile || uploadingAvatar}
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
