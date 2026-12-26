export type PageEntry<T> = { items: T[]; total: number; pages: number };
type Response<T> = { result: T; epoch: number };

const FRESH_MS = 30_000;
const MAX_ENTRIES = 50;
// 深翻页时按行数再限一次；当前查询即使单独超限，也保留它以支持返回原位置。
const MAX_ROWS = 4_000;

export function createPageCache<T>(pageSize: number, keepLongest = false) {
  const cache = new Map<string, PageEntry<T> & { savedAt: number }>();
  const pending = new Map<string, Promise<Response<unknown>>>();
  const listeners = new Set<() => void>();
  let rows = 0;
  let epoch = 0;

  function get(key: string) {
    if (typeof window === "undefined") return;
    const entry = cache.get(key);
    if (entry) {
      cache.delete(key);
      cache.set(key, entry);
    }
    return entry;
  }

  function set(key: string, entry: PageEntry<T>, expectedEpoch = epoch) {
    if (typeof window === "undefined" || expectedEpoch !== epoch) return false;
    const previous = cache.get(key);
    // 同一轮的文件夹预览不能截短已刷新的列表。
    if (keepLongest && previous && previous.pages > entry.pages) return true;
    rows += entry.items.length - (previous?.items.length ?? 0);
    cache.delete(key);
    cache.set(key, { ...entry, savedAt: Date.now() });
    while (cache.size > 1 && (cache.size > MAX_ENTRIES || rows > MAX_ROWS)) {
      const [oldest, value] = cache.entries().next().value!;
      rows -= value.items.length;
      cache.delete(oldest);
    }
    return true;
  }

  function request<R>(key: string, page: number, task: () => Promise<R>, size = pageSize) {
    const stamp = epoch;
    const run = () => task().then(result => ({ result, epoch: stamp }));
    if (typeof window === "undefined") return run();
    const id = JSON.stringify([key, page, size]);
    const existing = pending.get(id);
    if (existing) return existing as Promise<Response<R>>;
    const promise = run();
    pending.set(id, promise);
    const cleanup = () => {
      if (pending.get(id) === promise) pending.delete(id);
    };
    promise.then(cleanup, cleanup);
    return promise;
  }

  function clear() {
    cache.clear();
    pending.clear();
    rows = 0;
    epoch++;
    listeners.forEach(listener => listener());
  }

  function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }

  return {
    get, set, request, clear, subscribe,
    getEpoch: () => epoch,
    isCurrent: (value: number) => value === epoch,
    isFresh: ({ savedAt }: { savedAt: number }) => Date.now() - savedAt < FRESH_MS,
  };
}
