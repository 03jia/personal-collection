import { describe, expect, it } from "vitest";
import { extractFirstUrl } from "./parse";

describe("extractFirstUrl", () => {
  it("extracts a URL before Chinese punctuation", () => {
    expect(extractFirstUrl("看这篇 https://a.com/x?y=1，很好")).toBe(
      "https://a.com/x?y=1",
    );
  });

  it("trims wrapping punctuation", () => {
    expect(extractFirstUrl("(https://a.com/b).")).toBe("https://a.com/b");
  });

  it("extracts a URL from a WeChat-style share", () => {
    expect(
      extractFirstUrl("【值得收藏】\n\n这篇文章很有启发 https://example.com/article。"),
    ).toBe("https://example.com/article");
  });

  it("returns null when the body has no URL", () => {
    expect(extractFirstUrl("没有链接")).toBeNull();
  });

  it("rejects non-http protocols", () => {
    expect(extractFirstUrl("javascript://alert(1)")).toBeNull();
  });
});
