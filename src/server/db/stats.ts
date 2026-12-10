/** Asia/Shanghai 不实行夏令时，固定为 UTC+8。 */
const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000;

/** 统计卡片“本周”的起点：Asia/Shanghai 六天前的零点（含今天共 7 天），与服务器时区无关。 */
export function weekStart(): Date {
  const shanghai = new Date(Date.now() + SHANGHAI_OFFSET_MS);
  return new Date(
    Date.UTC(shanghai.getUTCFullYear(), shanghai.getUTCMonth(), shanghai.getUTCDate() - 6) -
      SHANGHAI_OFFSET_MS,
  );
}
