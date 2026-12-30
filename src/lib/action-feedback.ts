"use client";

import { toast } from "sonner";
import { ACCOUNT_CHANGED } from "./read-api";
import { listReturnPath, saveReturnPath } from "./return-path";

export function loginHref(): string {
  const { pathname, search, searchParams } = new URL(window.location.href);
  const next = pathname === "/save"
    ? saveReturnPath(searchParams.get("url") ?? "", searchParams.get("title") ?? "", searchParams.get("reenter") === "1")
    : listReturnPath(pathname, search);
  return `/login?next=${encodeURIComponent(next)}`;
}

export function notifyFailure(result: { message: string; code?: string }): void {
  if (result.code === "DEMO_READ_ONLY") {
    toast.info(result.message);
    return;
  }
  if (result.code !== "UNAUTHENTICATED") {
    toast.error(result.message);
    return;
  }

  if (result.message === ACCOUNT_CHANGED.message) {
    toast.error("账号已切换", {
      id: "session-expired",
      description: "已停止操作。请先保留未保存的内容，再刷新页面确认当前账号。",
      duration: Infinity,
      action: { label: "刷新页面", onClick: () => window.location.reload() },
    });
    return;
  }

  toast.error("登录状态已失效", {
    id: "session-expired",
    description: "重新登录后会回到当前页面。",
    duration: Infinity,
    action: {
      label: "重新登录",
      onClick: () => window.location.assign(loginHref()),
    },
  });
}
