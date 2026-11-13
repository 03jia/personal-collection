"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { resetPasswordAction, type AuthState } from "../actions";
import { PasswordField } from "@/components/password-field";

const initial: AuthState = { error: null };

export function ResetForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(resetPasswordAction, initial);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [clientError, setClientError] = useState<string | null>(null);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    if (password.length < 10) {
      event.preventDefault();
      setClientError("密码至少 10 位");
      return;
    }
    if (password !== confirm) {
      event.preventDefault();
      setClientError("两次输入的密码不一致");
      return;
    }
    setClientError(null);
  }

  return (
    <div>
      <form action={action} onSubmit={handleSubmit} noValidate>
        <input type="hidden" name="token" value={token} />

        <PasswordField
          id="password"
          label="新密码"
          autoComplete="new-password"
          minLength={10}
          placeholder="至少 10 位"
          value={password}
          onChange={(value) => {
            setPassword(value);
            if (clientError) setClientError(null);
          }}
        />
        <PasswordField
          id="confirmPassword"
          label="确认新密码"
          autoComplete="new-password"
          minLength={10}
          placeholder="再次输入新密码"
          value={confirm}
          onChange={(value) => {
            setConfirm(value);
            if (clientError) setClientError(null);
          }}
          className="mt-4"
        />

        {(clientError || state.error) && (
          <p
            role="alert"
            className="mt-4 rounded-control border border-accent/20 bg-accent/8 px-3.5 py-2.5 text-[13px] leading-relaxed text-accent"
          >
            {clientError ?? state.error}
          </p>
        )}

        <button type="submit" disabled={pending} className="btn btn-primary mt-7 h-11 w-full disabled:opacity-60">
          {pending ? "保存中…" : "设置新密码"}
        </button>
      </form>

      <p className="mt-6 text-[11.5px] leading-relaxed text-muted">
        保存后该账号在所有设备上都会退出登录，需要用新密码重新登录。
      </p>
      <p className="mt-6 border-t border-border pt-5 text-[12.5px] text-muted">
        链接失效了？
        <Link
          href="/forgot"
          className="ml-1 text-ink underline decoration-border underline-offset-4 hover:decoration-ink"
        >
          重新申请
        </Link>
      </p>
    </div>
  );
}
