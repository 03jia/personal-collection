"use client";

import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { CloseIcon } from "@/components/icons";
import { Confirm } from "@/components/confirm";
import { Modal } from "@/components/modal";
import { notifyFailure } from "@/lib/action-feedback";
import { getThemePreference, setThemePreference, type ThemePreference } from "@/lib/theme";
import { cn } from "@/lib/utils";
import {
  addAiAccountAction,
  changePasswordAction,
  deleteAiAccountAction,
  refreshAiModelsAction,
  setActiveAiAccountAction,
  testAiAccountAction,
  updateAiModelAction,
  updateAiPromptAction,
  updateProfileAction,
} from "../actions";
import type { Failure } from "@/features/collection/action-guard";
import { readAiSettings } from "../reads";
import type { PublicAiAccount, PublicSettings } from "../types";
import { SettingsAiTab } from "./settings-ai-tab";
import { SettingsDataTab } from "./settings-data-tab";
import { SettingsProfileTab } from "./settings-profile-tab";
import { SettingsSecurityTab } from "./settings-security-tab";

type Tab = "profile" | "ai" | "security" | "data";

const AI_LOAD_FAILED = "AI 设置读取失败，请检查网络后重试";

export function SettingsDialog({
  userId,
  email,
  settings,
  initialTab = "profile",
  onClose,
}: {
  userId: string;
  email: string;
  settings: PublicSettings;
  initialTab?: Tab;
  onClose: () => void;
}) {
  const titleId = useId();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [theme, setTheme] = useState<ThemePreference>("system");

  useEffect(() => {
    setTheme(getThemePreference());
  }, []);

  const [displayName, setDisplayName] = useState(settings.displayName ?? "");
  const [avatarUrl, setAvatarUrl] = useState(settings.avatarUrl ?? "");
  const [savingProfile, setSavingProfile] = useState(false);

  const [aiStatus, setAiStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [aiError, setAiError] = useState("");
  const [accounts, setAccounts] = useState<PublicAiAccount[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [keyInput, setKeyInput] = useState("");
  const [labelInput, setLabelInput] = useState("");
  const [savingKey, setSavingKey] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PublicAiAccount | null>(null);

  const [prompt, setPrompt] = useState("");
  const [savingPrompt, setSavingPrompt] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  // AI 账户与 Prompt 不在页面快照里，第一次进入 AI 分页时读取；失败后点“重试”回到 idle 再读一次。
  useEffect(() => {
    if (tab !== "ai" || aiStatus !== "idle") return;
    setAiStatus("loading");
    void readAiSettings(userId)
      .catch((): Failure => ({ ok: false, message: AI_LOAD_FAILED }))
      .then((result) => {
        if (!result.ok || !result.value) {
          const failure: Failure = result.ok ? { ok: false, message: AI_LOAD_FAILED } : result;
          if (failure.code === "UNAUTHENTICATED") notifyFailure(failure);
          setAiError(failure.message);
          setAiStatus("error");
          return;
        }
        const loaded = result.value;
        setAccounts(loaded.accounts);
        setActiveId(loaded.activeId);
        setAdding(loaded.accounts.length === 0);
        setPrompt(loaded.prompt ?? "");
        setAiStatus("ready");
      });
  }, [tab, aiStatus, userId]);

  function applyAccounts(next: PublicAiAccount[], nextActive?: string | null) {
    setAccounts(next);
    setActiveId(nextActive !== undefined ? nextActive : (next[0]?.id ?? null));
  }

  async function reload() {
    const result = await readAiSettings(userId);
    if (!result.ok) return notifyFailure(result);
    if (!result.value) return toast.error("读取账户失败，请重新打开设置");
    applyAccounts(result.value.accounts, result.value.activeId);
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
  }

  async function handleModelChange(account: PublicAiAccount, model: string) {
    setBusyId(account.id);
    const result = await updateAiModelAction({ id: account.id, model });
    setBusyId(null);
    if (!result.ok) return notifyFailure(result);

    setAccounts((prev) =>
      prev.map((item) => (item.id === account.id ? { ...item, model } : item)),
    );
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
          <SettingsProfileTab
            email={email}
            displayName={displayName}
            setDisplayName={setDisplayName}
            avatarUrl={avatarUrl}
            setAvatarUrl={setAvatarUrl}
            savingProfile={savingProfile}
            handleSaveProfile={handleSaveProfile}
            theme={theme}
            setTheme={setTheme}
            setThemePreference={setThemePreference}
          />
        ) : tab === "ai" && aiStatus === "error" ? (
          <div
            role="alert"
            className="mt-5 rounded-[14px] border border-dashed border-border px-4 py-5 text-center text-[12.5px] text-muted"
          >
            <p>{aiError}</p>
            <button type="button" onClick={() => setAiStatus("idle")} className="btn btn-secondary btn-sm mt-3">
              重试
            </button>
          </div>
        ) : tab === "ai" && aiStatus !== "ready" ? (
          <p
            role="status"
            className="mt-5 rounded-[14px] border border-dashed border-border px-4 py-5 text-center text-[12.5px] text-muted"
          >
            正在读取 AI 设置…
          </p>
        ) : tab === "ai" ? (
          <SettingsAiTab
            accounts={accounts}
            activeId={activeId}
            busyId={busyId}
            adding={adding}
            keyInput={keyInput}
            labelInput={labelInput}
            savingKey={savingKey}
            prompt={prompt}
            savingPrompt={savingPrompt}
            setAdding={setAdding}
            setKeyInput={setKeyInput}
            setLabelInput={setLabelInput}
            setPrompt={setPrompt}
            setDeleteTarget={setDeleteTarget}
            handleActivate={handleActivate}
            handleTest={handleTest}
            handleModelChange={handleModelChange}
            handleRefreshModels={handleRefreshModels}
            handleAddAccount={handleAddAccount}
            handleSavePrompt={handleSavePrompt}
          />
        ) : tab === "data" ? (
          <SettingsDataTab />
        ) : (
          <SettingsSecurityTab
            currentPassword={currentPassword}
            setCurrentPassword={setCurrentPassword}
            newPassword={newPassword}
            setNewPassword={setNewPassword}
            confirmPassword={confirmPassword}
            setConfirmPassword={setConfirmPassword}
            savingPassword={savingPassword}
            handleChangePassword={handleChangePassword}
          />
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
