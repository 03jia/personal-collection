"use client";

import { LogoutIcon } from "@/components/icons";
import { logoutAction } from "@/features/auth/actions";
import { clearCollectionCache } from "./collection-cache";
import { clearMemoCache } from "@/features/memos/components/memo-cache";
import { clearMemoDrafts } from "@/features/memos/components/use-memo-draft";

export function LogoutButton({ collapsed }: { collapsed: boolean }) {
  return (
    <form
      action={logoutAction}
      onSubmit={() => {
        clearCollectionCache();
        clearMemoCache();
        clearMemoDrafts();
      }}
    >
      <button
        type="submit"
        aria-label="退出登录"
        title={collapsed ? "退出登录" : undefined}
        className="icon-button"
      >
        <LogoutIcon size={15} />
      </button>
    </form>
  );
}
