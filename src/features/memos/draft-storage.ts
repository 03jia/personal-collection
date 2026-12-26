export const prefix = "pc.memos.draft.v1:";
export const resetKey = "pc.memos.draft-reset";
export const resetEvent = "pc:memo-drafts-cleared";

export function clearMemoDrafts() {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index));
    for (const key of keys) if (key?.startsWith(prefix)) localStorage.removeItem(key);
    localStorage.setItem(resetKey, String(Date.now()));
  } catch {
    // Browser storage may be disabled; logout must remain available.
  }
  window.dispatchEvent(new Event(resetEvent));
}
