// 给首屏组件及统计字段留出空间。只交付完整快照，不能把截断的结果当成全量用于搜索。
const MAX_DATASET_BYTES = 2 * 1024 * 1024;

export function boundedDataset<T>(rows: T[], limit: number): T[] | null {
  if (rows.length > limit) return null;
  let bytes = 2; // JSON 数组的方括号
  for (const [index, row] of rows.entries()) {
    bytes += Buffer.byteLength(JSON.stringify(row)) + (index ? 1 : 0);
    if (bytes > MAX_DATASET_BYTES) return null;
  }
  return rows;
}
