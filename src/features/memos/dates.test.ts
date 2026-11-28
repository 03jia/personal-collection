import { describe, expect, it } from "vitest";
import { localDateKey, memoDayRange, memoMonthRange } from "./dates";

describe("memo local date ranges", () => {
  it("formats local days and handles leap months and year boundaries", () => {
    expect(localDateKey(new Date(2026, 0, 2, 23))).toBe("2026-01-02");
    expect(memoDayRange("2026-12-31")).toEqual({ createdFrom: new Date(2026, 11, 31).toISOString(), createdBefore: new Date(2027, 0, 1).toISOString() });
    expect(memoMonthRange(new Date(2028, 1, 20))).toEqual({ createdFrom: new Date(2028, 1, 1).toISOString(), createdBefore: new Date(2028, 2, 1).toISOString() });
  });

  it("uses calendar midnights rather than a fixed 24 hours across daylight saving changes", () => {
    for (const [key, month, day] of [["2026-03-08", 2, 8], ["2026-11-01", 10, 1]] as const) {
      const range = memoDayRange(key);
      expect(range).toEqual({ createdFrom: new Date(2026, month, day).toISOString(), createdBefore: new Date(2026, month, day + 1).toISOString() });
      if (Intl.DateTimeFormat().resolvedOptions().timeZone === "America/Los_Angeles") {
        expect((Date.parse(range.createdBefore) - Date.parse(range.createdFrom)) / 3600000).toBe(month === 2 ? 23 : 25);
      }
    }
  });
});
