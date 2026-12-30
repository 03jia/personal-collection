import { resetKey, resetEvent } from "@/lib/session-reset";

export const prefix = "pc.memos.draft.v1:";

export function clearMemoDrafts(userId?: string) {
  try {
    const scope = userId ? `${prefix}${userId}:` : prefix;
    const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index));
    for (const key of keys) if (key?.startsWith(scope)) localStorage.removeItem(key);
    localStorage.setItem(resetKey, userId ? `${userId}:${Date.now()}` : String(Date.now()));
  } catch {
    // Browser storage may be disabled; logout must remain available.
  }
  window.dispatchEvent(new Event(resetEvent));
}
