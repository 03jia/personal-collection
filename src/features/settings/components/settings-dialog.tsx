"use client";

import { useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CloseIcon } from "@/components/icons";
import { Confirm } from "@/components/confirm";
import { Modal } from "@/components/modal";
import { navigateTabs } from "@/components/tab-navigation";
import { notifyFailure } from "@/lib/action-feedback";
import { actionFailure } from "@/lib/action-failure";
import { getThemePreference, setThemePreference, type ThemePreference } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { AvatarCropError, compressAvatarFile } from "./avatar-crop";
import {
  addAiAccountAction,
  changePasswordAction,
  deleteAiAccountAction,
  refreshAiModelsAction,
  setActiveAiAccountAction,
  testAiAccountAction,
  updateAiModelAction,
  updateProfileAction,
} from "../actions";
import type { Failure } from "@/features/collection/action-guard";
import { readAiSettings } from "../reads";
import type { PublicAiAccount, PublicSettings } from "../types";
import { SettingsAiTab } from "./settings-ai-tab";
import { SettingsDataTab } from "./settings-data-tab";
import { SettingsProfileTab } from "./settings-profile-tab";
import { SettingsSecurityTab } from "./settings-security-tab";

const TABS = [
  ["profile", "个人资料"], ["ai", "AI 设置"], ["security", "安全"], ["data", "数据"],
] as const;
type Tab = (typeof TABS)[number][0];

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
  const router = useRouter();
  const titleId = useId();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [theme, setTheme] = useState<ThemePreference>("system");

  useEffect(() => {
    setTheme(getThemePreference());
  }, []);

  const [savedProfile, setSavedProfile] = useState(settings);
  const [profileConfirm, setProfileConfirm] = useState<"discard" | "remove" | null>(null);
  const [displayName, setDisplayName] = useState(settings.displayName ?? "");
  const [avatarUrl, setAvatarUrl] = useState(settings.avatarUrl ?? "");
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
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
        setAiStatus("ready");
      });
  }, [tab, aiStatus, userId]);

  function applyAccounts(next: PublicAiAccount[], nextActive?: string | null) {
    setAccounts(next);
    setActiveId(nextActive !== undefined ? nextActive : (next[0]?.id ?? null));
  }

  async function reload() {
    const result = await readAiSettings(userId).catch(actionFailure);
    if (!result.ok) return notifyFailure(result);
    if (!result.value) return toast.error("读取账户失败，请重新打开设置");
    applyAccounts(result.value.accounts, result.value.activeId);
  }

  function requestClose() {
    if (savingProfile || uploadingAvatar) return;
    if (displayName.trim() !== (savedProfile.displayName ?? "") || avatarUrl !== (savedProfile.avatarUrl ?? "")) {
      setProfileConfirm("discard");
      return;
    }
    onClose();
  }

  async function handleUploadAvatar(file: File) {
    setUploadingAvatar(true);
    try {
      const compressed = await compressAvatarFile(file);
      const body = new FormData();
      body.append("file", compressed);

      const response = await fetch("/api/avatar", { method: "POST", body, headers: { "X-Expected-User-Id": userId } });
      const data = (await response.json().catch(() => null)) as
        | { ok: true; avatarUrl: string }
        | { ok: false; code?: string; message?: string }
        | null;

      if (!response.ok || !data || !data.ok) {
        notifyFailure({
          message: (data && !data.ok && data.message) || "头像上传失败，请稍后重试",
          code: data && !data.ok ? data.code : undefined,
        });
        return;
      }

      setAvatarUrl(data.avatarUrl);
      setSavedProfile(previous => ({ ...previous, avatarUrl: data.avatarUrl }));
      router.refresh();
      toast.success("头像已更新");
    } catch (error) {
      toast.error(error instanceof AvatarCropError ? error.message : "头像上传失败，请稍后重试");
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleSaveProfile() {
    if (savingProfile || uploadingAvatar) return;
    setSavingProfile(true);
    const input = {
      displayName: displayName.trim() || null,
      avatarUrl: avatarUrl.trim() || null,
    };
    const result = await updateProfileAction(userId, { ...input, original: savedProfile }).catch(actionFailure);
    setSavingProfile(false);
    if (!result.ok) return notifyFailure(result);

    const saved = result.value ?? input;
    setSavedProfile(saved);
    setDisplayName(saved.displayName ?? "");
    setAvatarUrl(saved.avatarUrl ?? "");
    toast.success("资料已更新");
  }

  async function handleChangePassword() {
    if (!currentPassword) return toast.error("请输入当前密码");
    if (newPassword.length < 10) return toast.error("新密码至少 10 位");
    if (newPassword !== confirmPassword) return toast.error("两次输入的新密码不一致");

    setSavingPassword(true);
    const result = await changePasswordAction(userId, {
      currentPassword,
      password: newPassword,
      confirmPassword,
    }).catch(actionFailure);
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
    const result = await addAiAccountAction(userId, { apiKey: keyInput, label: labelInput.trim() || null }).catch(actionFailure);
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
    const result = await deleteAiAccountAction(userId, target.id).catch(actionFailure);
    setBusyId(null);
    if (!result.ok) return notifyFailure(result);

    toast.success("账户已删除");
    await reload();
  }

  async function handleActivate(account: PublicAiAccount) {
    if (account.id === activeId) return;
    setBusyId(account.id);
    const result = await setActiveAiAccountAction(userId, account.id).catch(actionFailure);
    setBusyId(null);
    if (!result.ok) return notifyFailure(result);

    setActiveId(account.id);
  }

  async function handleModelChange(account: PublicAiAccount, model: string) {
    setBusyId(account.id);
    const result = await updateAiModelAction(userId, { id: account.id, model }).catch(actionFailure);
    setBusyId(null);
    if (!result.ok) return notifyFailure(result);

    setAccounts((prev) =>
      prev.map((item) => (item.id === account.id ? { ...item, model } : item)),
    );
  }

  async function handleRefreshModels(account: PublicAiAccount) {
    setBusyId(account.id);
    const result = await refreshAiModelsAction(userId, account.id).catch(actionFailure);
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
    const result = await testAiAccountAction(userId, account.id).catch(actionFailure);
    setBusyId(null);
    if (!result.ok) return notifyFailure(result);
    toast.success(`连接成功，${account.model} 可用`);
  }

  return (
    <Modal labelledBy={titleId} className="modal-backdrop" onEscape={requestClose}>
      <div className="modal-panel modal-panel--settings sheet-in max-w-[34rem]">
        <div className="settings-modal-header">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 id={titleId} className="modal-title">
                设置
              </h2>
              <p className="modal-hint">维护个人资料、AI 生成偏好、安全与数据备份。</p>
            </div>
            <button
              type="button"
              onClick={requestClose}
              disabled={savingProfile || uploadingAvatar}
              aria-label="关闭"
              className="icon-button -mr-1 -mt-1"
            >
              <CloseIcon size={16} />
            </button>
          </div>

          <div role="tablist" aria-label="设置分类" className="mt-4 flex gap-1">
            {TABS.map(([key, label]) => (
              <button
                key={key}
                id={`${titleId}-${key}`}
                type="button"
                role="tab"
                tabIndex={tab === key ? 0 : -1}
                aria-controls={`${titleId}-panel`}
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                onKeyDown={event => navigateTabs(event, index => setTab(TABS[index][0]))}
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
        </div>

        <div className="settings-modal-body" id={`${titleId}-panel`} role="tabpanel" aria-labelledby={`${titleId}-${tab}`}>
          {tab === "profile" ? (
            <SettingsProfileTab
              userId={userId}
              email={email}
              displayName={displayName}
              setDisplayName={setDisplayName}
              avatarUrl={avatarUrl}
              onUploadAvatar={handleUploadAvatar}
              onRemoveAvatar={() => setProfileConfirm("remove")}
              uploadingAvatar={uploadingAvatar}
              savingProfile={savingProfile}
              handleSaveProfile={handleSaveProfile}
              theme={theme}
              setTheme={setTheme}
              setThemePreference={setThemePreference}
            />
          ) : tab === "ai" && aiStatus === "error" ? (
            <div
              role="alert"
              className="rounded-[14px] border border-dashed border-border px-4 py-5 text-center text-[12.5px] text-muted"
            >
              <p>{aiError}</p>
              <button type="button" onClick={() => setAiStatus("idle")} className="btn btn-secondary btn-sm mt-3">
                重试
              </button>
            </div>
          ) : tab === "ai" && aiStatus !== "ready" ? (
            <p
              role="status"
              className="rounded-[14px] border border-dashed border-border px-4 py-5 text-center text-[12.5px] text-muted"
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
              setAdding={setAdding}
              setKeyInput={setKeyInput}
              setLabelInput={setLabelInput}
              setDeleteTarget={setDeleteTarget}
              handleActivate={handleActivate}
              handleTest={handleTest}
              handleModelChange={handleModelChange}
              handleRefreshModels={handleRefreshModels}
              handleAddAccount={handleAddAccount}
            />
          ) : tab === "data" ? (
            <SettingsDataTab userId={userId} />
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
      </div>

      {profileConfirm === "remove" && (
        <Confirm title="移除头像？" message="点击「保存资料」后，当前头像将被删除。"
          confirmLabel="确认移除" onCancel={() => setProfileConfirm(null)}
          onConfirm={() => { setAvatarUrl(""); setProfileConfirm(null); }} />
      )}
      {profileConfirm === "discard" && (
        <Confirm title="放弃未保存的资料修改？" message="关闭后将放弃本次未保存的更改。已上传的新头像不受影响。"
          cancelLabel="继续编辑" confirmLabel="放弃" onCancel={() => setProfileConfirm(null)} onConfirm={onClose} />
      )}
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
