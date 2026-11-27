"use client";

import { LogoutIcon } from "@/components/icons";
import { logoutAction } from "@/features/auth/actions";
import { clearCollectionCache } from "./collection-cache";

export function LogoutButton({ collapsed }: { collapsed: boolean }) {
  async function handleLogout() {
    clearCollectionCache();
    await logoutAction();
  }

  return (
    <form action={handleLogout}>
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
