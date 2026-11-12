import { describe, expect, it } from "vitest";
import { safeNextPath } from "./next-path";

describe("safeNextPath", () => {
  it("accepts local paths with query strings", () => {
    expect(safeNextPath("/save?url=https%3A%2F%2Fexample.com&title=Hi")).toBe(
      "/save?url=https%3A%2F%2Fexample.com&title=Hi",
    );
  });

  it("rejects external and protocol-relative paths", () => {
    expect(safeNextPath("https://example.com")).toBeNull();
    expect(safeNextPath("//example.com")).toBeNull();
    expect(safeNextPath("/\\example.com")).toBeNull();
  });

  it("rejects control characters and non-string values", () => {
    expect(safeNextPath("/save\nnext")).toBeNull();
    expect(safeNextPath(null)).toBeNull();
    expect(safeNextPath(["/save"])).toBeNull();
  });
});
