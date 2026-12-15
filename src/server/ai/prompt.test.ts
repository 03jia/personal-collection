import { describe, expect, it } from "vitest";
import {
  DEFAULT_AI_PROMPT,
  DEFAULT_TITLE_PROMPT,
  buildTitleMessages,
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

  it("labels skill source and content", () => {
    const messages = buildIntroMessages({
      kind: "skill",
      title: "tdd",
      url: "https://www.skills.sh/owner/repo/tdd",
      source: "owner/repo/tdd",
      content: "简介：先写测试再实现。",
    });

    expect(messages[0]).toEqual({ role: "system", content: DEFAULT_AI_PROMPT });
    expect(messages[1].content).toContain("分类：Skill");
    expect(messages[1].content).toContain("来源：owner/repo/tdd");
    expect(messages[1].content).toContain("简介：先写测试再实现。");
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

it.each(["prompt", "memo"] as const)("isolates the %s title prompt and bounds the body", kind => {
  const input = { kind, content: "  原文\n  " + "字".repeat(6000), aiPrompt: "额外备注要求" };
  const [system, user] = buildTitleMessages(input);
  expect(system).toEqual({ role: "system", content: DEFAULT_TITLE_PROMPT });
  expect(system.content).not.toContain(input.aiPrompt);
  expect(user.content).toBe((kind === "prompt" ? "提示词" : "随记") + "正文：\n原文 " + "字".repeat(5997));
});
