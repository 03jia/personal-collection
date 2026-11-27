"use client";

import { useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckIcon, CloseIcon, PlusIcon, TrashIcon } from "@/components/icons";
import { Confirm } from "@/components/confirm";
import { Modal } from "@/components/modal";
import { notifyFailure } from "@/lib/action-feedback";
import { getThemePreference, setThemePreference, type ThemePreference } from "@/lib/theme";
import { cn } from "@/lib/utils";
import {
  addAiAccountAction,
  changePasswordAction,
  deleteAiAccountAction,
  getAiSettingsAction,
  refreshAiModelsAction,
  setActiveAiAccountAction,
  testAiAccountAction,
  updateAiModelAction,
  updateAiPromptAction,
  updateProfileAction,
} from "../actions";
import type { PublicAiAccount, PublicSettings } from "../types";
import { UserAvatar } from "./user-avatar";

type Tab = "profile" | "ai" | "security" | "data";

const FIELD = "field";
const LABEL = "form-label";
const THEME_OPTIONS = [
  ["system", "跟随系统"],
  ["light", "浅色"],
  ["dark", "深色"],
] as const;

export function SettingsDialog({
  email,
  settings,
  initialTab = "profile",
  onClose,
}: {
  email: string;
  settings: PublicSettings;
  initialTab?: Tab;
  onClose: () => void;
}) {
  const router = useRouter();
  const titleId = useId();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [theme, setTheme] = useState<ThemePreference>("system");

  useEffect(() => {
    setTheme(getThemePreference());
  }, []);

  const [displayName, setDisplayName] = useState(settings.displayName ?? "");
  const [avatarUrl, setAvatarUrl] = useState(settings.avatarUrl ?? "");
  const [savingProfile, setSavingProfile] = useState(false);

  const [accounts, setAccounts] = useState<PublicAiAccount[]>(settings.aiAccounts);
  const [activeId, setActiveId] = useState(settings.aiActiveAccountId);
  const [adding, setAdding] = useState(settings.aiAccounts.length === 0);
  const [keyInput, setKeyInput] = useState("");
  const [labelInput, setLabelInput] = useState("");
  const [savingKey, setSavingKey] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PublicAiAccount | null>(null);

  const [prompt, setPrompt] = useState(settings.aiPrompt ?? "");
  const [savingPrompt, setSavingPrompt] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  function applyAccounts(next: PublicAiAccount[], nextActive?: string | null) {
    setAccounts(next);
    setActiveId(nextActive !== undefined ? nextActive : (next[0]?.id ?? null));
  }

  async function reload() {
    const result = await getAiSettingsAction();
    if (!result.ok) return notifyFailure(result);
    if (!result.value) return toast.error("读取账户失败，请重新打开设置");
    applyAccounts(result.value.accounts, result.value.activeId);
    router.refresh();
  }

  async function handleSaveProfile() {
    setSavingProfile(true);
    const result = await updateProfileAction({
      displayName: displayName.trim() || null,
      avatarUrl: avatarUrl.trim() || null,
    });
    setSavingProfile(false);
    if (!result.ok) return notifyFailure(result);

    toast.success("资料已更新");
    router.refresh();
  }

  async function handleChangePassword() {
    if (!currentPassword) return toast.error("请输入当前密码");
    if (newPassword.length < 10) return toast.error("新密码至少 10 位");
    if (newPassword !== confirmPassword) return toast.error("两次输入的新密码不一致");

    setSavingPassword(true);
    const result = await changePasswordAction({
      currentPassword,
      password: newPassword,
      confirmPassword,
    });
    setSavingPassword(false);
    if (!result.ok) return notifyFailure(result);

    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    toast.success("密码已更新");
  }

  async function handleAddAccount() {
    if (!keyInput.trim()) return toast.error("请填写 API Key");
    setSavingKey(true);
    const result = await addAiAccountAction({ apiKey: keyInput, label: labelInput.trim() || null });
    setSavingKey(false);
    if (!result.ok) return notifyFailure(result);

    setKeyInput("");
    setLabelInput("");
    setAdding(false);
    toast.success("账户已添加");
    await reload();
  }

  async function handleDeleteAccount() {
    const target = deleteTarget;
    if (!target) return;
    setDeleteTarget(null);
    setBusyId(target.id);
    const result = await deleteAiAccountAction(target.id);
    setBusyId(null);
    if (!result.ok) return notifyFailure(result);

    toast.success("账户已删除");
    await reload();
  }

  async function handleActivate(account: PublicAiAccount) {
    if (account.id === activeId) return;
    setBusyId(account.id);
    const result = await setActiveAiAccountAction(account.id);
    setBusyId(null);
    if (!result.ok) return notifyFailure(result);

    setActiveId(account.id);
    router.refresh();
  }

  async function handleModelChange(account: PublicAiAccount, model: string) {
    setBusyId(account.id);
    const result = await updateAiModelAction({ id: account.id, model });
    setBusyId(null);
    if (!result.ok) return notifyFailure(result);

    setAccounts((prev) =>
      prev.map((item) => (item.id === account.id ? { ...item, model } : item)),
    );
    router.refresh();
  }

  async function handleRefreshModels(account: PublicAiAccount) {
    setBusyId(account.id);
    const result = await refreshAiModelsAction(account.id);
    setBusyId(null);
    if (!result.ok) return notifyFailure(result);

    const models = result.value ?? [];
    setAccounts((prev) =>
      prev.map((item) =>
        item.id === account.id
          ? { ...item, models, model: models.includes(item.model) ? item.model : models[0] }
          : item,
      ),
    );
    toast.success(`已读取 ${models.length} 个可用模型`);
    router.refresh();
  }

  async function handleTest(account: PublicAiAccount) {
    setBusyId(account.id);
    const result = await testAiAccountAction(account.id);
    setBusyId(null);
    if (!result.ok) return notifyFailure(result);
    toast.success(`连接成功，${account.model} 可用`);
  }

  async function handleSavePrompt() {
    setSavingPrompt(true);
    const result = await updateAiPromptAction({ prompt });
    setSavingPrompt(false);
    if (!result.ok) return notifyFailure(result);
    toast.success("Prompt 已保存");
    router.refresh();
  }

  return (
    <Modal labelledBy={titleId} className="modal-backdrop" onEscape={onClose}>
      <div className="modal-panel sheet-in max-w-[34rem]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id={titleId} className="modal-title">
              设置
            </h2>
            <p className="modal-hint">维护个人资料、AI 生成偏好、安全与数据备份。</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="icon-button -mr-1 -mt-1"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <div role="tablist" aria-label="设置分类" className="mt-5 flex gap-1 border-b border-border">
          {(
            [
              ["profile", "个人资料"],
              ["ai", "AI 设置"],
              ["security", "安全"],
              ["data", "数据"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={cn(
                "-mb-px border-b-2 px-3 py-2 text-[13px] transition-colors",
                tab === key
                  ? "border-ink text-ink"
                  : "border-transparent text-muted hover:text-ink",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "profile" ? (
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
          </div>
        ) : tab === "ai" ? (
          <div className="mt-5">
            <div className="flex items-center justify-between">
              <span className={LABEL}>DeepSeek 账户</span>
              {!adding && (
                <button
                  type="button"
                  onClick={() => setAdding(true)}
                  className="btn btn-secondary btn-sm -mt-1.5"
                >
                  <PlusIcon size={13} />
                  添加账户
                </button>
              )}
            </div>

            {accounts.length === 0 && !adding && (
              <p className="rounded-[14px] border border-dashed border-border px-4 py-5 text-center text-[12.5px] text-muted">
                还没有添加账户，添加后即可生成备注。
              </p>
            )}

            <div className="space-y-2">
              {accounts.map((account) => {
                const active = account.id === activeId;
                const busy = busyId === account.id;
                return (
                  <div
                    key={account.id}
                    className={cn(
                      "rounded-[14px] border px-3.5 py-3 transition-colors",
                      active ? "border-ink/35 bg-bg/60" : "border-border bg-bg/30",
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => void handleActivate(account)}
                        aria-pressed={active}
                        className="flex min-w-0 flex-1 items-start gap-2 text-left"
                      >
                        <span
                          className={cn(
                            "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border",
                            active
                              ? "border-ink bg-ink text-bg"
                              : "border-border text-transparent",
                          )}
                          aria-hidden
                        >
                          <CheckIcon size={10} />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-[13px] font-medium">
                            {account.label || `sk-…${account.keyHint}`}
                          </span>
                          <span className="mt-0.5 block truncate text-[11px] text-muted">
                            {account.label && (
                              <span className="font-mono">sk-…{account.keyHint}</span>
                            )}
                            {account.label && active && " · "}
                            {active && "当前使用"}
                          </span>
                        </span>
                      </button>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => void handleTest(account)}
                          disabled={busy}
                          className="btn btn-ghost btn-sm text-[11.5px] disabled:opacity-45"
                        >
                          {busy ? "处理中…" : "测试"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(account)}
                          disabled={busy}
                          aria-label={`删除账户 ${account.label || account.keyHint}`}
                          className="icon-button disabled:opacity-45"
                        >
                          <TrashIcon size={13} />
                        </button>
                      </div>
                    </div>

                    <div className="mt-2.5 flex items-center gap-2 pl-6">
                      <select
                        value={account.model}
                        onChange={(event) => void handleModelChange(account, event.target.value)}
                        disabled={busy || account.models.length === 0}
                        aria-label="选择模型"
                        className="select h-8 flex-1 font-mono text-[12px]"
                      >
                        {account.models.length === 0 && (
                          <option value={account.model}>{account.model}</option>
                        )}
                        {account.models.map((model) => (
                          <option key={model} value={model}>
                            {model}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => void handleRefreshModels(account)}
                        disabled={busy}
                        className="btn btn-ghost btn-sm shrink-0 text-[11.5px] disabled:opacity-45"
                      >
                        刷新模型
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {adding && (
              <div className="mt-3 rounded-[14px] border border-border bg-bg/45 px-4 py-3.5">
                <label className={LABEL} htmlFor="settings-api-key">
                  API Key
                </label>
                <input
                  id="settings-api-key"
                  type="password"
                  value={keyInput}
                  onChange={(event) => setKeyInput(event.target.value)}
                  maxLength={200}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="sk-…"
                  className={cn(FIELD, "font-mono")}
                />
                <label className={cn(LABEL, "mt-3")} htmlFor="settings-account-label">
                  备注名称（可选）
                </label>
                <input
                  id="settings-account-label"
                  value={labelInput}
                  onChange={(event) => setLabelInput(event.target.value)}
                  maxLength={40}
                  placeholder="例如：个人账户"
                  className={FIELD}
                />
                <p className="mt-2 text-[11.5px] text-muted">
                  保存前会校验 Key 并读取可用模型；Key 由服务端加密保存，不会回传到浏览器。
                </p>
                <div className="mt-3 flex justify-end gap-2">
                  {accounts.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setAdding(false);
                        setKeyInput("");
                        setLabelInput("");
                      }}
                      className="btn btn-secondary"
                    >
                      取消
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleAddAccount()}
                    disabled={savingKey}
                    className="btn btn-primary disabled:opacity-50"
                  >
                    {savingKey ? "校验中…" : "添加账户"}
                  </button>
                </div>
              </div>
            )}

            <div className="mt-5">
              <label className={LABEL} htmlFor="settings-ai-prompt">
                用户 Prompt
              </label>
              <textarea
                id="settings-ai-prompt"
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                rows={4}
                maxLength={2000}
                placeholder="留空使用默认提示词：60 字以内、只提炼功能、信息不足时不编造。"
                className={FIELD}
              />
              <div className="mt-1.5 flex items-center justify-between gap-3">
                <p className="text-[11.5px] text-muted">
                  追加在内置系统提示词之后，输入结构固定；{prompt.length}/2000
                </p>
                <button
                  type="button"
                  onClick={() => void handleSavePrompt()}
                  disabled={savingPrompt}
                  className="btn btn-secondary btn-sm shrink-0 disabled:opacity-50"
                >
                  {savingPrompt ? "保存中…" : "保存 Prompt"}
                </button>
              </div>
            </div>
          </div>
        ) : tab === "data" ? (
          <div className="mt-5 space-y-2">
            <p className="text-[12.5px] leading-relaxed text-muted">
              下载当前账号的全部收藏，作为离线备份。导出不包含 AI 账户与 API Key。
            </p>

            <a
              href="/api/export?format=json"
              className="flex items-center justify-between gap-3 rounded-[14px] border border-border bg-bg/30 px-4 py-3.5 transition-colors hover:border-ink/25 hover:bg-bg/60"
            >
              <span className="min-w-0">
                <span className="block text-[13px] font-medium">完整备份（JSON）</span>
                <span className="mt-0.5 block text-[11.5px] text-muted">
                  网站与 Skills 的全部字段、文件夹、标签与备注。
                </span>
              </span>
              <span className="btn btn-secondary btn-sm shrink-0">下载</span>
            </a>

            <a
              href="/api/export?format=html"
              className="flex items-center justify-between gap-3 rounded-[14px] border border-border bg-bg/30 px-4 py-3.5 transition-colors hover:border-ink/25 hover:bg-bg/60"
            >
              <span className="min-w-0">
                <span className="block text-[13px] font-medium">浏览器书签（HTML）</span>
                <span className="mt-0.5 block text-[11.5px] text-muted">
                  保留文件夹层级，可导入 Chrome、Edge 或 Safari；只含网站收藏。
                </span>
              </span>
              <span className="btn btn-secondary btn-sm shrink-0">下载</span>
            </a>
          </div>
        ) : (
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
        )}
      </div>

      {deleteTarget && (
        <Confirm
          title="删除 DeepSeek 账户"
          message={`删除后该 Key 将从数据库移除；${
            deleteTarget.id === activeId ? "删除的是当前账户，AI 生成会切换到剩余账户。" : "不影响其他账户。"
          }`}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void handleDeleteAccount()}
        />
      )}
    </Modal>
  );
}
