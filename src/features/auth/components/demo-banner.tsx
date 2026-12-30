"use client";

import { LogoutIcon } from "@/components/icons";
import { logoutAction } from "@/features/auth/actions";
import { clearCollectionCache } from "@/features/collection/components/collection-cache";
import { clearMemoCache } from "@/features/memos/components/memo-cache";
import { clearMemoDrafts } from "@/features/memos/draft-storage";

export function DemoBanner({ userId }: { userId: string }) {
  function handleLogout() {
    clearCollectionCache();
    clearMemoCache();
    clearMemoDrafts(userId);
  }

  return (
    <div role="status" className="demo-banner">
      <div className="demo-banner-main">
        <span aria-hidden className="demo-banner-dot" />
        <p className="demo-banner-text">
          <span className="demo-banner-text-full">
            演示模式 · 仅支持浏览，可打开编辑器体验但不会保存
          </span>
          <span className="demo-banner-text-short">
            演示模式 · 仅浏览，不会保存改动
          </span>
        </p>
      </div>
      <form action={logoutAction.bind(null, userId)} onSubmit={handleLogout} className="demo-banner-form">
        <button type="submit" className="demo-banner-exit">
          <LogoutIcon size={14} />
          <span>退出登录</span>
        </button>
      </form>
    </div>
  );
}
