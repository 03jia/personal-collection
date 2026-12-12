import { describe, expect, it } from "vitest";
import { formatCardDate } from "./format";

describe("formatCardDate", () => {
  it("formats in Asia/Shanghai with dots", () => {
    expect(formatCardDate("2026-12-02T17:30:00.000Z")).toBe("2026.12.03");
    expect(formatCardDate(new Date("2026-01-05T03:00:00.000Z"))).toBe("2026.01.05");
  });

  it("returns an empty string for invalid input", () => {
    expect(formatCardDate("not a date")).toBe("");
  });
});
