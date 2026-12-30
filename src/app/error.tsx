"use client";

import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { WarningIcon } from "@/components/icons";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const router = useRouter();
  const [retrying, startTransition] = useTransition();

  useEffect(() => {
    console.error("[page] render failed", { digest: error.digest });
  }, [error]);

  function handleRetry() {
    startTransition(() => {
      router.refresh();
      reset();
    });
  }

  return (
    <main className="app-bg flex min-h-screen items-center justify-center px-6 py-12">
      <div className="empty-state enter w-full max-w-xl">
        <span className="empty-plate">
          <WarningIcon size={22} />
        </span>
        <h1 className="mt-5 text-[17px] font-medium tracking-[-0.01em]">页面出了点问题</h1>
        <p className="mt-2 max-w-[24rem] text-[13.5px] leading-relaxed text-muted">
          请检查网络后重试。如果刚刚提交了修改，请先核对保存结果。
        </p>
        {error.digest && (
          <p className="mt-3 font-mono text-xs text-muted">错误编号 {error.digest}</p>
        )}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={handleRetry}
            disabled={retrying}
            className="btn btn-primary disabled:opacity-60"
          >
            {retrying ? "重试中…" : "重试"}
          </button>
          <a href="/sites" className="btn btn-secondary">
            回到收藏
          </a>
        </div>
      </div>
    </main>
  );
}
