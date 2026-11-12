import { describe, expect, it } from "vitest";
import {
  DEFAULT_AI_PROMPT,
  MAX_SITE_CONTENT,
  buildIntroMessages,
  hasEnoughContent,
} from "./prompt";

describe("prompt", () => {
  it("uses the default prompt when no custom prompt is set", () => {
    const messages = buildIntroMessages({
      kind: "site",
      title: "Example",
      url: "https://example.com",
      content: "一段足够长的页面正文，用来判断这个网站到底提供什么功能。",
    });

    expect(messages[0]).toEqual({ role: "system", content: DEFAULT_AI_PROMPT });
    expect(messages[1].content).toContain("标题：Example");
    expect(messages[1].content).toContain("https://example.com");
  });

  it("uses a custom prompt and includes skill source", () => {
    const messages = buildIntroMessages(
      {
        kind: "skill",
        title: "grill-me",
        url: "https://skills.sh/grill-me",
        source: "owner/repo",
        content: "在项目开始前拷问用户，逼出需求边界。",
      },
      "自定义提示词",
    );

    expect(messages[0]).toEqual({ role: "system", content: "自定义提示词" });
    expect(messages[1].content).toContain("分类：Skill");
    expect(messages[1].content).toContain("来源：owner/repo");
  });

  it("truncates site content", () => {
    const messages = buildIntroMessages({
      kind: "site",
      title: "Example",
      url: "https://example.com",
      content: "a".repeat(MAX_SITE_CONTENT + 100),
    });

    expect(messages[1].content).toContain("a".repeat(MAX_SITE_CONTENT));
    expect(messages[1].content).not.toContain("a".repeat(MAX_SITE_CONTENT + 1));
  });

  it("treats short content as insufficient", () => {
    expect(hasEnoughContent("太短了")).toBe(false);
    expect(hasEnoughContent("足够长的内容。".repeat(20))).toBe(true);
  });
});
