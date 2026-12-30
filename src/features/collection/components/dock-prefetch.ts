import { allowPrefetch } from "@/lib/allow-prefetch";
import { subscribeChanges } from "@/lib/cache-sync";
import { SESSION_EXPIRED_EVENT } from "@/lib/read-api";

export type DockDestination = "site" | "ai" | "memos" | "me";

const priority: Record<DockDestination, DockDestination[]> = {
  site: ["me", "ai", "memos"],
  ai: ["me", "site", "memos"],
  memos: ["me", "site", "ai"],
  me: ["site", "memos", "ai"],
};

const FRESH_MS = 30_000;
const INITIAL_MS = 600;
const GAP_MS = 800;
const recent = new Map<string, Map<DockDestination, number>>();
const resets = new Set<(owner?: string) => void>();

export function clearDockPrefetch(userId?: string) {
  if (userId === undefined) recent.clear();
  else recent.delete(userId);
  resets.forEach(reset => reset(userId));
}

if (typeof window !== "undefined") {
  window.addEventListener(SESSION_EXPIRED_EVENT, event => {
    clearDockPrefetch((event as CustomEvent<string>).detail);
  });
}

export function scheduleDockPrefetch(
  active: DockDestination,
  userId: string | undefined,
  publish: (targets: Set<DockDestination>) => void,
) {
  const warmed = new Set<DockDestination>();
  let timer: number | undefined;
  let idle: number | undefined;
  let last = -Infinity;

  function cancel() {
    window.clearTimeout(timer);
    if (idle !== undefined) window.cancelIdleCallback?.(idle);
    timer = idle = undefined;
  }

  function schedule() {
    cancel();
    if (!allowPrefetch()) return;
    const waiting = priority[active].filter(key => !warmed.has(key));
    if (!waiting.length) return;
    const stamps = userId ? recent.get(userId) : undefined;
    const earliest = Math.min(...waiting.map(key => (stamps?.get(key) ?? -Infinity) + FRESH_MS));
    // These timestamps live only in this document. Wall-clock corrections must not overflow the timer.
    const delay = Math.max(INITIAL_MS, Math.max(earliest, last + GAP_MS) - performance.now());
    timer = window.setTimeout(() => {
      if (!allowPrefetch()) return;
      if (window.requestIdleCallback) idle = window.requestIdleCallback(next);
      else next();
    }, delay);
  }

  function next() {
    idle = undefined;
    if (!allowPrefetch()) return;
    const stamps = userId ? recent.get(userId) : undefined;
    const target = priority[active].find(key =>
      !warmed.has(key) && performance.now() - (stamps?.get(key) ?? -Infinity) >= FRESH_MS,
    );
    if (target) warm(target);
    else schedule();
  }

  function warm(target: DockDestination) {
    if (navigator.onLine === false || target === active || warmed.has(target)) return;
    last = performance.now();
    warmed.add(target);
    if (userId) {
      const stamps = recent.get(userId) ?? new Map<DockDestination, number>();
      stamps.set(target, last);
      recent.set(userId, stamps);
    }
    publish(new Set(warmed));
    schedule();
  }

  function reset(owner?: string) {
    if (owner !== undefined && owner !== userId) return;
    cancel();
    warmed.clear();
    publish(new Set());
  }

  const unsubscribe = userId ? (["site", "skill", "prompt", "term", "memos"] as const).map(domain =>
    subscribeChanges(userId, domain, () => {
      const target = domain === "skill" || domain === "prompt" || domain === "term" ? "ai" : domain;
      recent.get(userId)?.delete(target);
      if (warmed.delete(target)) publish(new Set(warmed));
      if (target !== active) schedule();
    }),
  ) : [];
  resets.add(reset);
  document.addEventListener("visibilitychange", schedule);
  window.addEventListener("offline", cancel);
  window.addEventListener("online", schedule);
  schedule();
  return {
    warm,
    dispose() {
      cancel();
      resets.delete(reset);
      document.removeEventListener("visibilitychange", schedule);
      window.removeEventListener("offline", cancel);
      window.removeEventListener("online", schedule);
      unsubscribe.forEach(stop => stop());
    },
  };
}
