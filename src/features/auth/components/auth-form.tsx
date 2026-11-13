"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { loginAction, registerAction, type AuthState } from "../actions";
import { DevMailLink } from "./dev-mail-link";
import { PasswordField } from "@/components/password-field";
import { ResendVerificationForm } from "./resend-verification-form";

const initial: AuthState = { error: null };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const FIELD = "field mt-2";
const LABEL = "block text-[12.5px] font-medium tracking-[0.01em] text-muted";
const SUBMIT = "btn btn-primary mt-7 h-11 w-full disabled:opacity-60";

export function AuthForm({ next, notice }: { next?: string | null; notice?: string | null }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [loginState, login, loginPending] = useActionState(loginAction, initial);
  const [registerState, register, registerPending] = useActionState(registerAction, initial);
  const error = mode === "login" ? loginState.error : registerState.error;
  const unverified = mode === "login" && (loginState.error?.includes("尚未验证") ?? false);
  const [pendingDismissed, setPendingDismissed] = useState(false);
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [mismatch, setMismatch] = useState(false);
  const [clientError, setClientError] = useState<string | null>(null);

  function switchMode() {
    setMode(mode === "login" ? "register" : "login");
    setPendingDismissed(false);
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

  if (mode === "register" && registerState.pendingEmail && !pendingDismissed) {
    return (
      <div>
        <h2 className="font-display text-[28px] font-medium leading-tight tracking-[-0.025em]">
          去邮箱验证
        </h2>
        <p className="mt-3 text-[14px] leading-relaxed text-muted">
          账号已创建，验证邮件会发往{" "}
          <span className="break-all font-mono text-[12.5px] text-ink">
            {registerState.pendingEmail}
          </span>
          ，24 小时内有效。点邮件里的链接完成验证，验证后即登录。
        </p>

        {registerState.error && (
          <p
            role="alert"
            className="mt-4 rounded-control border border-accent/20 bg-accent/8 px-3.5 py-2.5 text-[13px] leading-relaxed text-accent"
          >
            {registerState.error}
          </p>
        )}

        <DevMailLink link={registerState.devLink} label="立即验证" />

        <ResendVerificationForm email={registerState.pendingEmail} />

        <p className="mt-9 border-t border-border pt-5 font-mono text-[10.5px] leading-[1.8] text-muted">
          未验证的账号不能登录。邮箱写错了请联系站点主人删除后重新注册。
          <br />
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setPendingDismissed(true);
            }}
            className="underline decoration-border underline-offset-4 hover:text-ink"
          >
            返回登录
          </button>
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-baseline justify-between">
        <h2 className="font-display text-[28px] font-medium leading-tight tracking-[-0.025em]">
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
      <p className="mt-3 text-[14px] leading-relaxed text-muted">
        {mode === "login" ? "用你的邮箱继续。" : "需要邀请码，注册后要验证邮箱。"}
      </p>

      {mode === "login" && notice && (
        <p
          role="status"
          className="mt-4 rounded-control border border-border bg-bg/40 px-3.5 py-2.5 text-[13px] leading-relaxed text-muted"
        >
          {notice}
        </p>
      )}

      <form
        action={mode === "login" ? login : register}
        onSubmit={handleSubmit}
        noValidate
        className="mt-8"
      >
        {next && <input type="hidden" name="next" value={next} />}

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

        {mode === "login" && (
          <div className="mt-2 flex justify-end">
            <Link
              href="/forgot"
              className="text-[12px] text-muted underline decoration-border underline-offset-4 transition-colors hover:text-ink hover:decoration-ink"
            >
              忘记密码？
            </Link>
          </div>
        )}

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
          <p role="alert" className="mt-4 rounded-control border border-accent/20 bg-accent/8 px-3.5 py-2.5 text-[13px] leading-relaxed text-accent">
            {clientError ?? error}
            {unverified && (
              <>
                {" "}
                <Link
                  href="/verify"
                  className="underline decoration-accent/40 underline-offset-4 hover:decoration-accent"
                >
                  重新发送验证邮件
                </Link>
              </>
            )}
          </p>
        )}

        <button
          type="submit"
          disabled={mode === "login" ? loginPending : registerPending}
          className={SUBMIT}
        >
          {mode === "login"
            ? loginPending
              ? "登录中…"
              : "进入收藏夹"
            : registerPending
              ? "创建中…"
              : "创建账号"}
        </button>
      </form>

      <p className="mt-9 border-t border-border pt-5 font-mono text-[10.5px] leading-[1.8] text-muted">
        会话保存在 httpOnly Cookie 中，30 天有效。
        <br />
        注册与修改密码都需要验证邮箱。
      </p>
    </div>
  );
}
