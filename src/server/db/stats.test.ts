import { afterEach, describe, expect, it, vi } from "vitest";
import { shanghaiDayRange, weekStart } from "./stats";

const originalTz = process.env.TZ;

describe("Shanghai calendar boundaries", () => {
  afterEach(() => {
    vi.useRealTimers();
    if (originalTz === undefined) delete process.env.TZ;
    else process.env.TZ = originalTz;
  });

  it.each(["UTC", "Asia/Shanghai", "America/Los_Angeles"])(
    "returns Shanghai midnight six days ago when the server runs in %s",
    (tz) => {
      process.env.TZ = tz;
      vi.useFakeTimers({ toFake: ["Date"] });
      // 上海 2026-12-10 23:30（UTC 12-10 15:30）
      vi.setSystemTime(new Date("2026-12-10T15:30:00Z"));
      expect(weekStart().toISOString()).toBe("2026-12-03T16:00:00.000Z");
      // 上海已跨到 12-11 00:30，UTC 仍是 12-10
      vi.setSystemTime(new Date("2026-12-10T16:30:00Z"));
      expect(weekStart().toISOString()).toBe("2026-12-04T16:00:00.000Z");
    },
  );

  it.each(["UTC", "America/Los_Angeles"])(
    "returns today's Shanghai half-open range when the server runs in %s",
    (tz) => {
      process.env.TZ = tz;
      vi.useFakeTimers({ toFake: ["Date"] });
      // 上海 2026-12-11 00:30
      vi.setSystemTime(new Date("2026-12-10T16:30:00Z"));
      expect(shanghaiDayRange()).toEqual({
        createdFrom: "2026-12-10T16:00:00.000Z",
        createdBefore: "2026-12-11T16:00:00.000Z",
      });
    },
  );
});
