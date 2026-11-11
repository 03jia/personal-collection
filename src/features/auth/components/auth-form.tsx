"use client";

import { useActionState, useState } from "react";
import { loginAction, registerAction, type AuthState } from "../actions";

const initial: AuthState = { error: null };

const FIELD =
  "mt-1.5 w-full rounded-control border border-border bg-bg px-3 py-2.5 text-[14px] outline-none transition-colors placeholder:text-muted/55 focus:border-ink/35";
const LABEL = "block text-[12px] font-medium text-muted";
const SUBMIT =
  "mt-6 w-full rounded-control bg-ink px-4 py-2.5 text-[14px] font-medium text-bg transition-transform duration-150 hover:-translate-y-px active:translate-y-0 disabled:opacity-60";

export function AuthForm() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [loginState, login] = useActionState(loginAction, initial);
  const [registerState, register] = useActionState(registerAction, initial);
  const error = mode === "login" ? loginState.error : registerState.error;

  return (
    <div>
      <div className="flex items-baseline justify-between">
        <h2 className="text-[22px] font-semibold tracking-[-0.02em]">
          {mode === "login" ? "登录" : "创建账号"}
        </h2>
        <button
          type="button"
          onClick={() => setMode(mode === "login" ? "register" : "login")}
          className="text-[12.5px] text-muted underline decoration-border underline-offset-4 transition-colors hover:text-ink hover:decoration-ink"
        >
          {mode === "login" ? "有邀请码？注册" : "已有账号？登录"}
        </button>
      </div>
      <p className="mt-2 text-[13px] leading-relaxed text-muted">
        {mode === "login" ? "用你的邮箱继续。" : "需要邀请码才能创建账号。"}
      </p>

      <form action={mode === "login" ? login : register} className="mt-7">
        <label className={LABEL} htmlFor="email">
          邮箱
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          placeholder="you@example.com"
          className={FIELD}
        />

        <label className={`${LABEL} mt-4`} htmlFor="password">
          密码
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          required
          minLength={mode === "login" ? 1 : 10}
          placeholder={mode === "login" ? "••••••••" : "至少 10 位"}
          className={FIELD}
        />

        {mode === "register" && (
          <>
            <label className={`${LABEL} mt-4`} htmlFor="invite">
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
          </>
        )}

        {error && (
          <p role="alert" className="mt-4 rounded-control bg-accent/10 px-3 py-2 text-[12.5px] text-accent">
            {error}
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
