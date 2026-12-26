// 重读多页时给前台交互预留连接。按原顺序合并，切换筛选或卸载后停止发新请求。
export async function refreshPagesInOrder<T>(
  count: number,
  read: (index: number) => Promise<T>,
  current: () => boolean,
) {
  const results: T[] = [];
  let next = 0;
  async function worker() {
    while (next < count && current()) {
      const index = next++;
      results[index] = await read(index);
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(3, count) }, worker));
    return results;
  } finally {
    next = count;
  }
}
