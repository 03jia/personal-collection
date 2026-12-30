import { exportCollection } from "./bookmarks";
import { getDb } from "./client";
import { exportMemos } from "./memos";

/** 文件夹和条目必须来自同一快照，否则并发移动时 HTML 可能遗漏收藏。 */
export function readBackup(userId: string, format: "json" | "html") {
  return getDb().transaction(async (tx) => {
    const collection = await exportCollection(userId, format === "html" ? "site" : undefined, tx);
    const memos = format === "json" ? await exportMemos(userId, tx) : [];
    return { ...collection, memos };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}
