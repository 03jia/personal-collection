"use client";

import { useEffect, useState, type ReactNode } from "react";
import { isSessionReset } from "@/lib/session-reset";

/** 退出后立即撤下其他标签页中的私人内容。服务端仍逐次核对页面账号。 */
export function SessionBoundary({ userId, children }: { userId: string; children: ReactNode }) {
  const [closedUser, setClosedUser] = useState<string>();
  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (isSessionReset(event, userId)) setClosedUser(userId);
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [userId]);

  if (closedUser !== userId) return children;
  return (
    <main className="app-bg flex min-h-dvh flex-col items-center justify-center gap-4 px-5 text-center">
      <h1 className="text-lg font-semibold">此页面的账号已退出</h1>
      <p className="text-sm text-muted" role="alert">已停止操作。请重新加载并确认当前登录的账号。</p>
      <button className="btn btn-primary" type="button" onClick={() => window.location.replace("/me")}>重新加载</button>
    </main>
  );
}
