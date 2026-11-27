"use client";

import { CheckIcon, PlusIcon, TrashIcon } from "@/components/icons";
import { cn } from "@/lib/utils";
import type { PublicAiAccount } from "../types";
import { FIELD, LABEL } from "./settings-fields";

type Props = {
  accounts: PublicAiAccount[];
  activeId: string | null;
  busyId: string | null;
  adding: boolean;
  keyInput: string;
  labelInput: string;
  savingKey: boolean;
  prompt: string;
  savingPrompt: boolean;
  setAdding: (value: boolean) => void;
  setKeyInput: (value: string) => void;
  setLabelInput: (value: string) => void;
  setPrompt: (value: string) => void;
  setDeleteTarget: (account: PublicAiAccount) => void;
  handleActivate: (account: PublicAiAccount) => Promise<void>;
  handleTest: (account: PublicAiAccount) => Promise<void>;
  handleModelChange: (account: PublicAiAccount, model: string) => Promise<void>;
  handleRefreshModels: (account: PublicAiAccount) => Promise<void>;
  handleAddAccount: () => Promise<unknown>;
  handleSavePrompt: () => Promise<unknown>;
};

export function SettingsAiTab({
  accounts,
  activeId,
  busyId,
  adding,
  keyInput,
  labelInput,
  savingKey,
  prompt,
  savingPrompt,
  setAdding,
  setKeyInput,
  setLabelInput,
  setPrompt,
  setDeleteTarget,
  handleActivate,
  handleTest,
  handleModelChange,
  handleRefreshModels,
  handleAddAccount,
  handleSavePrompt,
}: Props) {
  return (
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
  );
}
