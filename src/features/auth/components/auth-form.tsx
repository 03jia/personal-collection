"use client";

import { useActionState, useState } from "react";
import { loginAction, registerAction, type AuthState } from "../actions";
import { EyeIcon, EyeOffIcon } from "@/components/icons";

const initial: AuthState = { error: null };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const FIELD =
  "mt-1.5 w-full rounded-control border border-border bg-bg px-3 py-2.5 text-[14px] outline-none transition-colors placeholder:text-muted/55 focus:border-ink/35";
const FIELD_WITH_TOGGLE = `${FIELD} pr-11`;
const LABEL = "block text-[12px] font-medium text-muted";
const SUBMIT =
  "mt-6 w-full rounded-control bg-ink px-4 py-2.5 text-[14px] font-medium text-bg transition-transform duration-150 hover:-translate-y-px active:translate-y-0 disabled:opacity-60";

function PasswordField({
  id,
  label,
  autoComplete,
  minLength,
  placeholder,
  value,
  onChange,
  error,
  className,
}: {
  id: string;
  label: string;
  autoComplete: string;
  minLength?: number;
  placeholder: string;
  value?: string;
  onChange?: (value: string) => void;
  error?: string | null;
  className?: string;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className={className}>
      <label className={LABEL} htmlFor={id}>
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          name={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          required
          minLength={minLength}
          placeholder={placeholder}
          value={value}
          onChange={onChange ? (event) => onChange(event.target.value) : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={`${FIELD_WITH_TOGGLE} ${error ? "border-accent" : ""}`}
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? "隐藏密码" : "显示密码"}
          aria-pressed={visible}
          className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted transition-colors hover:text-ink focus-visible:text-ink"
        >
          {visible ? <EyeOffIcon size={15} /> : <EyeIcon size={15} />}
        </button>
      </div>
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-[12px] text-accent">
          {error}
        </p>
      )}
    </div>
  );
}

export function AuthForm() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [loginState, login] = useActionState(loginAction, initial);
  const [registerState, register] = useActionState(registerAction, initial);
  const error = mode === "login" ? loginState.error : registerState.error;
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [mismatch, setMismatch] = useState(false);
  const [clientError, setClientError] = useState<string | null>(null);

  function switchMode() {
    setMode(mode === "login" ? "register" : "login");
    setEmailError(null);
    setPassword("");
    setConfirm("");
    setMismatch(false);
    setClientError(null);
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    setClientError(null);
    if (!EMAIL_PATTERN.test(email.trim())) {
      event.preventDefault();
      setEmailError("请输入有效的邮箱地址");
      return;
    }
    setEmailError(null);
    if (!password) {
      event.preventDefault();
      setClientError("请输入密码");
      return;
    }
    if (mode === "login") return;
    if (password.length < 10) {
      event.preventDefault();
      setClientError("密码至少 10 位");
      return;
    }
    if (!confirm) {
      event.preventDefault();
      setClientError("请再次输入密码");
      return;
    }
    if (password !== confirm) {
      event.preventDefault();
      setMismatch(true);
      return;
    }
    setMismatch(false);
  }

  return (
    <div>
      <div className="flex items-baseline justify-between">
        <h2 className="text-[22px] font-semibold tracking-[-0.02em]">
          {mode === "login" ? "登录" : "创建账号"}
        </h2>
        <button
          type="button"
          onClick={switchMode}
          className="text-[12.5px] text-muted underline decoration-border underline-offset-4 transition-colors hover:text-ink hover:decoration-ink"
        >
          {mode === "login" ? "有邀请码？注册" : "已有账号？登录"}
        </button>
      </div>
      <p className="mt-2 text-[13px] leading-relaxed text-muted">
        {mode === "login" ? "用你的邮箱继续。" : "需要邀请码才能创建账号。"}
      </p>

      <form
        action={mode === "login" ? login : register}
        onSubmit={handleSubmit}
        noValidate
        className="mt-7"
      >
        <label className={LABEL} htmlFor="email">
          邮箱
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          maxLength={200}
          pattern="^[^\s@]+@[^\s@]+\.[^\s@]{2,}$"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            if (emailError && EMAIL_PATTERN.test(event.target.value.trim())) setEmailError(null);
          }}
          aria-invalid={emailError ? true : undefined}
          aria-describedby={emailError ? "email-error" : undefined}
          className={`${FIELD} ${emailError ? "border-accent" : ""}`}
        />
        {emailError && (
          <p id="email-error" className="mt-1.5 text-[12px] text-accent">
            {emailError}
          </p>
        )}

        <PasswordField
          id="password"
          label="密码"
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          minLength={mode === "login" ? 1 : 10}
          placeholder={mode === "login" ? "••••••••" : "至少 10 位"}
          value={password}
          onChange={setPassword}
          className="mt-4"
        />

        {mode === "register" && (
          <>
            <PasswordField
              id="confirmPassword"
              label="确认密码"
              autoComplete="new-password"
              minLength={10}
              placeholder="再次输入密码"
              value={confirm}
              onChange={(next) => {
                setConfirm(next);
                if (mismatch && next === password) setMismatch(false);
              }}
              error={mismatch ? "两次输入的密码不一致" : null}
              className="mt-4"
            />

            <div className="mt-4">
              <label className={LABEL} htmlFor="invite">
                邀请码
              </label>
              <input
                id="invite"
                name="invite"
                type="text"
                required
                autoComplete="off"
                placeholder="向站点主人索取"
                className={FIELD}
              />
            </div>
          </>
        )}

        {(clientError || error) && (
          <p role="alert" className="mt-4 rounded-control bg-accent/10 px-3 py-2 text-[12.5px] text-accent">
            {clientError ?? error}
          </p>
        )}

        <button type="submit" className={SUBMIT}>
          {mode === "login" ? "进入收藏夹" : "创建并登录"}
        </button>
      </form>

      <p className="mt-8 border-t border-border pt-5 font-mono text-[10.5px] leading-relaxed text-muted">
        会话保存在 httpOnly Cookie 中，30 天有效。
        <br />
        忘记密码请联系站点主人重置。
      </p>
    </div>
  );
}
