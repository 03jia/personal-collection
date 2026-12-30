/** 旧版本的退出标记只有时间戳，仍按全局退出处理。 */
export const resetKey = "pc.memos.draft-reset";
export const resetEvent = "pc:memo-drafts-cleared";

export function isSessionReset(event: StorageEvent, userId: string) {
  if (event.key === null) return true;
  if (event.key !== resetKey) return false;
  const marker = event.newValue;
  return !marker?.includes(":") || marker.startsWith(userId + ":");
}
