/** Asia/Shanghai 不实行夏令时，固定为 UTC+8。 */
const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000;

/** Asia/Shanghai 当天往前 daysAgo 天的零点，与服务器时区无关。 */
function shanghaiMidnight(daysAgo: number): Date {
  const shanghai = new Date(Date.now() + SHANGHAI_OFFSET_MS);
  return new Date(
    Date.UTC(shanghai.getUTCFullYear(), shanghai.getUTCMonth(), shanghai.getUTCDate() - daysAgo) -
      SHANGHAI_OFFSET_MS,
  );
}

/** 统计卡片“本周”的起点：Asia/Shanghai 六天前的零点（含今天共 7 天），与服务器时区无关。 */
export function weekStart(): Date {
  return shanghaiMidnight(6);
}

/** Asia/Shanghai 当天的半开区间，格式与浏览器 memoDayRange() 相同，便于比较。 */
export function shanghaiDayRange(): { createdFrom: string; createdBefore: string } {
  return {
    createdFrom: shanghaiMidnight(0).toISOString(),
    createdBefore: shanghaiMidnight(-1).toISOString(),
  };
}
