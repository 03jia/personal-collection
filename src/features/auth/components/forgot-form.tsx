"use client";

import Link from "next/link";
import { useActionState } from "react";
import { requestPasswordResetAction, type AuthState } from "../actions";
import { DevMailLink } from "./dev-mail-link";

const initial: AuthState = { error: null };

export function ForgotForm() {
  const [state, action, pending] = useActionState(requestPasswordResetAction, initial);

  return (
    <div>
      <form action={action}>
        <label
          className="block text-[12.5px] font-medium tracking-[0.01em] text-muted"
          htmlFor="forgot-email"
        >
          邮箱
        </label>
        <input
          id="forgot-email"
          name="email"
          type="email"
          required
          autoComplete="email"
          maxLength={200}
          placeholder="you@example.com"
          className="field mt-2"
        />

        {state.error && (
          <p
            role="alert"
            className="mt-4 rounded-control border border-accent/20 bg-accent/8 px-3.5 py-2.5 text-[13px] leading-relaxed text-accent"
          >
            {state.error}
          </p>
        )}
        {state.notice && (
          <p
            role="status"
            className="mt-4 rounded-control border border-border bg-bg/40 px-3.5 py-2.5 text-[13px] leading-relaxed text-muted"
          >
            {state.notice}
          </p>
        )}
        <DevMailLink link={state.devLink} label="重置密码" />

        <button type="submit" disabled={pending} className="btn btn-primary mt-7 h-11 w-full disabled:opacity-60">
          {pending ? "发送中…" : "发送重置链接"}
        </button>
      </form>

      <p className="mt-9 border-t border-border pt-5 text-[12.5px] text-muted">
        想起来了？
        <Link
          href="/login"
          className="ml-1 text-ink underline decoration-border underline-offset-4 hover:decoration-ink"
        >
          返回登录
        </Link>
      </p>
    </div>
  );
}
