import type { MemoDateRange } from "./schema";

export function localDateKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function memoDayRange(key = localDateKey()): MemoDateRange {
  const [year, month, day] = key.split("-").map(Number);
  const start = new Date(year, month - 1, day);
  const end = new Date(year, month - 1, day + 1);
  return { createdFrom: start.toISOString(), createdBefore: end.toISOString() };
}

export function memoMonthRange(month: Date): MemoDateRange {
  return {
    createdFrom: new Date(month.getFullYear(), month.getMonth(), 1).toISOString(),
    createdBefore: new Date(month.getFullYear(), month.getMonth() + 1, 1).toISOString(),
  };
}
