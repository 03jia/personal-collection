"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { formatRelativeTime } from "@/lib/format";

const Clock = createContext<{ now: Date; utc: boolean } | null>(null);

/** 首帧按取数时间和 UTC 显示，接管后同一页只维护一个时钟。 */
export function RelativeTimeProvider({ initialTime, children }: { initialTime: number; children: ReactNode }) {
  const [clock, setClock] = useState(() => ({ now: new Date(initialTime), utc: true }));

  useEffect(() => {
    let timer: number | undefined;
    function sync() {
      window.clearTimeout(timer);
      if (document.visibilityState === "hidden") return;
      setClock({ now: new Date(), utc: false });
      timer = window.setTimeout(sync, 60_000);
    }
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  return <Clock.Provider value={clock}>{children}</Clock.Provider>;
}

export function RelativeTime({ value, prefix }: { value: string; prefix?: string }) {
  const clock = useContext(Clock);
  return <time dateTime={value}>{prefix}{formatRelativeTime(value, clock?.now, clock?.utc)}</time>;
}
