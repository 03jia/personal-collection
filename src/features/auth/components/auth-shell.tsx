import Link from "next/link";
import type { ReactNode } from "react";
import { Brand } from "@/components/brand";

/** /verify、/forgot、/reset 共用的居中藏书票布局，沿用登录页的品牌与纸卡质感。 */
export function AuthShell({
  label,
  title,
  hint,
  children,
}: {
  label: string;
  title: string;
  hint: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="auth-shell-page">
      <header className="auth-shell-header">
        <Brand href="/" subtitle="PRIVATE LIBRARY" />
        <Link href="/login" className="auth-back-pill">
          ← 返回登录
        </Link>
      </header>
      <div className="auth-shell-stage">
        <section className="auth-bookplate enter w-full max-w-[26rem]">
          <div className="auth-notches" aria-hidden="true">
            <span data-kind="site" />
            <span data-kind="skill" />
            <span data-kind="memo" />
          </div>
          <p className="section-label">{label}</p>
          <h1 className="mt-3 font-display text-[26px] font-medium leading-tight tracking-[-0.025em]">
            {title}
          </h1>
          <div className="auth-rule" aria-hidden="true" />
          <p className="mt-4 text-[13.5px] leading-relaxed text-muted">{hint}</p>
          <div className="mt-6">{children}</div>
        </section>
      </div>
    </main>
  );
}
