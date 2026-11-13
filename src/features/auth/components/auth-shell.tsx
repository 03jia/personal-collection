import type { ReactNode } from "react";
import { Brand } from "@/components/brand";

/** /verify、/forgot、/reset 共用的居中单列布局，沿用登录页的品牌与排版 token。 */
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
    <main className="flex min-h-screen flex-col bg-bg">
      <header className="px-6 py-7 sm:px-10">
        <Brand href="/" subtitle="PRIVATE LIBRARY" />
      </header>
      <div className="flex flex-1 items-start justify-center px-6 pb-20 pt-6 sm:pt-12">
        <section className="enter w-full max-w-[26rem]">
          <p className="section-label">{label}</p>
          <h1 className="mt-4 font-display text-[28px] font-medium leading-tight tracking-[-0.025em]">
            {title}
          </h1>
          <p className="mt-3 text-[14px] leading-relaxed text-muted">{hint}</p>
          <div className="mt-8">{children}</div>
        </section>
      </div>
    </main>
  );
}
