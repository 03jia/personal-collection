import type { CollectionKind } from "./kinds";

type Domain = CollectionKind | "memos";
let channel: BroadcastChannel | undefined;

function getChannel() {
  if (typeof window === "undefined" || !window.BroadcastChannel) return;
  try {
    return channel ??= new window.BroadcastChannel("pc-cache-sync");
  } catch {
    return undefined;
  }
}

export function broadcastChange(userId: string, domain: Domain) {
  try {
    getChannel()?.postMessage({ userId, domain });
  } catch {
    // 浏览器禁用跨页通信时，写入本身仍然成功。
  }
}

export function subscribeChanges(userId: string, domain: Domain, refresh: () => void) {
  const bus = getChannel();
  function receive({ data }: MessageEvent) {
    if (data?.userId === userId && data.domain === domain) refresh();
  }
  bus?.addEventListener("message", receive);
  return () => bus?.removeEventListener("message", receive);
}

// 仅恢复本次改动且仍为乐观版本的条目，保留并发写入的其他记录。
function recordRollback<T extends { id: string }>(before: T[], after: T[]) {
  const previous = new Map(before.map(item => [item.id, item]));
  const applied = new Map(after.map(item => [item.id, item]));
  return (current: T[]) => {
    const restored = current.flatMap(item => {
      if (applied.get(item.id) !== item) return [item];
      const old = previous.get(item.id);
      return old ? [old] : [];
    });
    const present = new Set(current.map(item => item.id));
    before.forEach((item, index) => {
      if (!applied.has(item.id) && !present.has(item.id)) restored.splice(index, 0, item);
    });
    return restored;
  };
}

// 在乐观写入期间合并失效通知，避免读到写入前的服务端状态。
export function createWriteTracker() {
  let pending = 0;
  let deferred: (() => void) | undefined;
  let version = 0;
  return {
    get version() { return version; },
    defer(refresh: () => void) {
      if (!pending) return false;
      deferred = refresh;
      return true;
    },
    patch<T extends { id: string }>(
      before: T[], update: (items: T[]) => T[], publish: (items: T[]) => void,
      current: () => T[] | undefined, optimistic: boolean,
    ) {
      const after = update(before);
      version++;
      if (optimistic) pending++;
      publish(after);
      let settled = false;
      function finish(rollback: boolean) {
        if (settled) return;
        settled = true;
        const items = current();
        if (rollback && items) {
          version++;
          publish(recordRollback(before, after)(items));
        }
        if (optimistic && --pending === 0 && deferred) {
          const refresh = deferred;
          deferred = undefined;
          refresh();
        }
      }
      return { rollback: () => finish(true), commit: () => finish(false) };
    },
  };
}
