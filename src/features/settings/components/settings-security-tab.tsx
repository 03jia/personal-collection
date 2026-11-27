"use client";

import { FIELD, LABEL } from "./settings-fields";

type Props = {
  currentPassword: string;
  setCurrentPassword: (value: string) => void;
  newPassword: string;
  setNewPassword: (value: string) => void;
  confirmPassword: string;
  setConfirmPassword: (value: string) => void;
  savingPassword: boolean;
  handleChangePassword: () => Promise<unknown>;
};

export function SettingsSecurityTab({
  currentPassword,
  setCurrentPassword,
  newPassword,
  setNewPassword,
  confirmPassword,
  setConfirmPassword,
  savingPassword,
  handleChangePassword,
}: Props) {
  return (
    <div className="mt-5">
      <p className="text-[12.5px] leading-relaxed text-muted">
        修改登录密码，保存后立即生效。账号邮箱已验证，其它设备保持登录。
      </p>

      <div className="mt-4">
        <label className={LABEL} htmlFor="settings-current-password">
          当前密码
        </label>
        <input
          id="settings-current-password"
          type="password"
          autoComplete="current-password"
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
          className={FIELD}
        />
      </div>

      <div className="mt-3">
        <label className={LABEL} htmlFor="settings-new-password">
          新密码
        </label>
        <input
          id="settings-new-password"
          type="password"
          autoComplete="new-password"
          minLength={10}
          placeholder="至少 10 位"
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          className={FIELD}
        />
      </div>

      <div className="mt-3">
        <label className={LABEL} htmlFor="settings-confirm-password">
          确认新密码
        </label>
        <input
          id="settings-confirm-password"
          type="password"
          autoComplete="new-password"
          minLength={10}
          placeholder="再次输入新密码"
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          className={FIELD}
        />
      </div>

      <div className="mt-5 flex items-center justify-between gap-3">
        <p className="text-[11.5px] leading-relaxed text-muted">
          忘记当前密码？用登录页的「忘记密码」重置。
        </p>
        <button
          type="button"
          onClick={() => void handleChangePassword()}
          disabled={savingPassword}
          className="btn btn-primary btn-sm shrink-0 disabled:opacity-50"
        >
          {savingPassword ? "保存中…" : "更新密码"}
        </button>
      </div>
    </div>
  );
}
