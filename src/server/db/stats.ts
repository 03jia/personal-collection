/** 统计卡片“本周”的起点：服务器本地时区六天前的零点（含今天共 7 天）。 */
export function weekStart(): Date {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - 6);
  return start;
}
