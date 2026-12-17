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
const SUBMIT = "btn btn-primary mt-6 w-full disabled:opacity-60";

function BookplateNotches() {
  return (
    <div className="auth-notches" aria-hidden="true">
      <span data-kind="site" />
      <span data-kind="skill" />
      <span data-kind="memo" />
    </div>
  );
}

export function AuthForm({
  next,
  notice,
  demoEnabled = false,
}: {
  next?: string | null;
  notice?: string | null;
  demoEnabled?: boolean;
}) {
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
      <div className="auth-bookplate">
        <BookplateNotches />
        <h1 className="auth-card-title font-display">去邮箱验证</h1>
        <div className="auth-rule" aria-hidden="true" />
        <p className="mt-4 text-[13.5px] leading-relaxed text-muted">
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

        <p className="mt-6 border-t border-border pt-4 font-mono text-[10.5px] leading-[1.8] text-muted">
          未验证的账号不能登录。邮箱写错了请联系站点主人删除后重新注册。
          <br />
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setPendingDismissed(true);
            }}
            className="auth-switch-btn mt-1"
          >
            返回登录
          </button>
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="auth-bookplate">
        <BookplateNotches />
        <h1 className="auth-card-title font-display">
          {mode === "login" ? "登录" : "创建账号"}
        </h1>
        <div className="auth-rule" aria-hidden="true" />

        {mode === "login" && notice && (
          <p
            role="status"
            className="mt-5 rounded-control border border-border bg-bg/45 px-3.5 py-2.5 text-[13px] leading-relaxed text-muted"
          >
            {notice}
          </p>
        )}

        <form
          action={mode === "login" ? login : register}
          onSubmit={handleSubmit}
          noValidate
          className="mt-6"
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
            labelAside={
              mode === "login" ? (
                <Link href="/forgot" className="auth-forgot-link">
                  忘记密码？
                </Link>
              ) : undefined
            }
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
                onChange={(nextValue) => {
                  setConfirm(nextValue);
                  if (mismatch && nextValue === password) setMismatch(false);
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
      </div>

      <p className="auth-switch">
        <span>{mode === "login" ? "有邀请码？" : "已有账号？"}</span>
        <button type="button" onClick={switchMode} className="auth-switch-btn">
          {mode === "login" ? "注册账号" : "返回登录"}
        </button>
      </p>

      {demoEnabled && (
        <div className="auth-demo-wrap">
          <a
            href={next ? `/demo?next=${encodeURIComponent(next)}` : "/demo"}
            className="auth-demo-link"
          >
            免登录体验演示 →
          </a>
        </div>
      )}
    </div>
  );
}
