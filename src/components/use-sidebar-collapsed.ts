"use client";

import { useSyncExternalStore } from "react";
import { readPreference, writePreference } from "@/lib/preferences";

const KEY = "pc.sidebar";
const STATES = ["open", "collapsed"] as const;
type SidebarState = (typeof STATES)[number];

const listeners = new Set<() => void>();
// 仅在 localStorage 不可用时记住本页内的选择。
let memory: SidebarState | null = null;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): SidebarState {
  return memory ?? readPreference(KEY, STATES, "open");
}

function getServerSnapshot(): SidebarState {
  return "open";
}

function setSidebarCollapsed(collapsed: boolean) {
  const value: SidebarState = collapsed ? "collapsed" : "open";
  writePreference(KEY, value);
  memory = readPreference(KEY, STATES, "open") === value ? null : value;
  listeners.forEach((listener) => listener());
}

/** 侧栏折叠偏好：客户端导航挂载时首帧即为本机偏好；首次水合先用服务端的展开状态，避免不一致。 */
export function useSidebarCollapsed(): [boolean, (collapsed: boolean) => void] {
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return [state === "collapsed", setSidebarCollapsed];
}
