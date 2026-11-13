"use client";

import { useActionState } from "react";
import { resendVerificationAction, type AuthState } from "../actions";
import { DevMailLink } from "./dev-mail-link";

const initial: AuthState = { error: null };

export function ResendVerificationForm({
  email,
  submitLabel = "重新发送验证邮件",
}: {
  /** 已知邮箱时隐藏输入框，直接重发。 */
  email?: string;
  submitLabel?: string;
}) {
  const [state, action, pending] = useActionState(resendVerificationAction, initial);

  return (
    <form action={action} className="mt-4">
      {email ? (
        <input type="hidden" name="email" value={email} />
      ) : (
        <input
          name="email"
          type="email"
          required
          autoComplete="email"
          maxLength={200}
          placeholder="you@example.com"
          aria-label="邮箱"
          className="field"
        />
      )}

      {state.error && (
        <p role="alert" className="mt-3 text-[12.5px] leading-relaxed text-accent">
          {state.error}
        </p>
      )}
      {state.notice && (
        <p role="status" className="mt-3 text-[12.5px] leading-relaxed text-muted">
          {state.notice}
        </p>
      )}
      <DevMailLink link={state.devLink} label="重新验证" />

      <button
        type="submit"
        disabled={pending}
        className={`btn btn-secondary w-full disabled:opacity-50 ${email ? "" : "mt-3"}`}
      >
        {pending ? "发送中…" : submitLabel}
      </button>
    </form>
  );
}
