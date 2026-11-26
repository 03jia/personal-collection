import type { Metadata } from "next";
import { WarningIcon } from "@/components/icons";

export const metadata: Metadata = { title: "页面不存在" };

export default function NotFoundPage() {
  return (
    <main className="app-bg flex min-h-screen items-center justify-center px-6 py-12">
      <div className="empty-state enter w-full max-w-xl">
        <span className="empty-plate">
          <WarningIcon size={22} />
        </span>
        <h1 className="mt-5 text-[17px] font-medium tracking-[-0.01em]">找不到这个页面</h1>
        <p className="mt-2 max-w-[24rem] text-[13.5px] leading-relaxed text-muted">
          链接可能已失效。
        </p>
        <a href="/sites" className="btn btn-primary mt-6">
          回到收藏
        </a>
      </div>
    </main>
  );
}
