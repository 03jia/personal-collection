"use client";

import { toast } from "sonner";

export function loginHref(): string {
  const next = `${window.location.pathname}${window.location.search}`;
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
