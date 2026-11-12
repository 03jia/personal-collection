"use client";

import { useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CloseIcon } from "@/components/icons";
import { Confirm } from "@/components/confirm";
import { Modal } from "@/components/modal";
import { cn } from "@/lib/utils";
import {
  clearAiKeyAction,
  saveAiKeyAction,
  testAiKeyAction,
  updateAiPromptAction,
  updateProfileAction,
} from "../actions";
import type { PublicSettings } from "../types";
import { UserAvatar } from "./user-avatar";

type Tab = "profile" | "ai";

const FIELD = "field";
const LABEL = "form-label";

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

  const [displayName, setDisplayName] = useState(settings.displayName ?? "");
  const [avatarUrl, setAvatarUrl] = useState(settings.avatarUrl ?? "");
  const [savingProfile, setSavingProfile] = useState(false);

  const [hint, setHint] = useState(settings.aiKeyHint);
  const [editingKey, setEditingKey] = useState(!settings.aiKeyHint);
  const [keyInput, setKeyInput] = useState("");
  const [savingKey, setSavingKey] = useState(false);
  const [testingKey, setTestingKey] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);

  const [prompt, setPrompt] = useState(settings.aiPrompt ?? "");
  const [savingPrompt, setSavingPrompt] = useState(false);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !clearOpen) onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, clearOpen]);

  async function handleSaveProfile() {
    setSavingProfile(true);
    const result = await updateProfileAction({
      displayName: displayName.trim() || null,
      avatarUrl: avatarUrl.trim() || null,
    });
    setSavingProfile(false);
    if (!result.ok) return toast.error(result.message);

    toast.success("资料已更新");
    router.refresh();
  }

  async function handleSaveKey() {
    if (!keyInput.trim()) return toast.error("请填写 API Key");
    setSavingKey(true);
    const result = await saveAiKeyAction({ apiKey: keyInput });
    setSavingKey(false);
    if (!result.ok) return toast.error(result.message);

    setHint(result.value ?? "");
    setKeyInput("");
    setEditingKey(false);
    toast.success("API Key 已保存");
    router.refresh();
  }

  async function handleTestKey() {
    setTestingKey(true);
    const result = await testAiKeyAction();
    setTestingKey(false);
    if (!result.ok) return toast.error(result.message);
    toast.success("连接成功，Key 可用");
  }

  async function handleClearKey() {
    setClearOpen(false);
    const result = await clearAiKeyAction();
    if (!result.ok) return toast.error(result.message);

    setHint(null);
    setKeyInput("");
    setEditingKey(true);
    toast.success("API Key 已清除");
    router.refresh();
  }

  async function handleSavePrompt() {
    setSavingPrompt(true);
    const result = await updateAiPromptAction({ prompt });
    setSavingPrompt(false);
    if (!result.ok) return toast.error(result.message);
    toast.success("Prompt 已保存");
    router.refresh();
  }

  return (
    <Modal labelledBy={titleId} className="modal-backdrop">
      <div className="modal-panel sheet-in max-w-[34rem]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id={titleId} className="modal-title">
              设置
            </h2>
            <p className="modal-hint">维护个人资料与 AI 生成偏好。</p>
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
          </div>
        ) : (
          <div className="mt-5">
            <div className="rounded-[14px] border border-border bg-bg/45 px-4 py-3">
              <div className="flex items-center justify-between text-[12.5px]">
                <span className="text-muted">提供方</span>
                <span className="font-mono">DeepSeek</span>
              </div>
              <div className="mt-2 flex items-center justify-between text-[12.5px]">
                <span className="text-muted">模型</span>
                <span className="font-mono">deepseek-chat</span>
              </div>
            </div>

            <div className="mt-4">
              <label className={LABEL} htmlFor="settings-api-key">
                API Key
              </label>
              {hint && !editingKey ? (
                <div className="flex items-center gap-2">
                  <div className="field flex flex-1 items-center font-mono text-[12.5px] text-muted">
                    sk-…{hint}
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingKey(true)}
                    className="btn btn-secondary shrink-0"
                  >
                    更新
                  </button>
                  <button
                    type="button"
                    onClick={() => setClearOpen(true)}
                    className="btn btn-secondary shrink-0"
                  >
                    清除
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <input
                    id="settings-api-key"
                    type="password"
                    value={keyInput}
                    onChange={(event) => setKeyInput(event.target.value)}
                    maxLength={200}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="sk-…"
                    className={cn(FIELD, "flex-1 font-mono")}
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveKey()}
                    disabled={savingKey}
                    className="btn btn-primary shrink-0 disabled:opacity-50"
                  >
                    {savingKey ? "保存中…" : "保存"}
                  </button>
                  {hint && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingKey(false);
                        setKeyInput("");
                      }}
                      className="btn btn-secondary shrink-0"
                    >
                      取消
                    </button>
                  )}
                </div>
              )}
              <p className="mt-1.5 text-[11.5px] text-muted">
                Key 由服务端加密保存，只用于生成备注，不会回传到浏览器。
              </p>
            </div>

            <div className="mt-3 flex justify-end">
              <button
                type="button"
                onClick={() => void handleTestKey()}
                disabled={!hint || testingKey}
                className="btn btn-secondary disabled:opacity-45"
              >
                {testingKey ? "测试中…" : "测试连接"}
              </button>
            </div>

            <div className="mt-4">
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
                  只替换系统提示词，输入结构固定；{prompt.length}/2000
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
        )}
      </div>

      {clearOpen && (
        <Confirm
          title="清除 API Key"
          message="清除后 AI 生成将不可用，直到重新配置。"
          confirmLabel="清除"
          onCancel={() => setClearOpen(false)}
          onConfirm={() => void handleClearKey()}
        />
      )}
    </Modal>
  );
}
