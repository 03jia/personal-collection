import { describe, expect, it } from "vitest";
import { applyMarkdownFormat } from "./markdown-editor";

describe("applyMarkdownFormat", () => {
  it("wraps and unwraps bold text, and inserts placeholder when empty", () => {
    const empty = applyMarkdownFormat("", 0, 0, "bold");
    expect(empty).toEqual({ value: "**加粗文字**", selectionStart: 2, selectionEnd: 6 });

    const wrapped = applyMarkdownFormat("你好世界", 2, 4, "bold");
    expect(wrapped).toEqual({ value: "你好**世界**", selectionStart: 4, selectionEnd: 6 });

    const unwrappedOuter = applyMarkdownFormat(wrapped.value, wrapped.selectionStart, wrapped.selectionEnd, "bold");
    expect(unwrappedOuter).toEqual({ value: "你好世界", selectionStart: 2, selectionEnd: 4 });

    const unwrappedInner = applyMarkdownFormat("**世界**", 0, 6, "bold");
    expect(unwrappedInner).toEqual({ value: "世界", selectionStart: 0, selectionEnd: 2 });
  });

  it("wraps and unwraps italic text, and inserts placeholder when empty", () => {
    const empty = applyMarkdownFormat("abc", 3, 3, "italic");
    expect(empty).toEqual({ value: "abc*斜体文字*", selectionStart: 4, selectionEnd: 8 });

    const wrapped = applyMarkdownFormat("hello world", 0, 5, "italic");
    expect(wrapped).toEqual({ value: "*hello* world", selectionStart: 1, selectionEnd: 6 });

    const unwrapped = applyMarkdownFormat(wrapped.value, wrapped.selectionStart, wrapped.selectionEnd, "italic");
    expect(unwrapped).toEqual({ value: "hello world", selectionStart: 0, selectionEnd: 5 });
  });

  it("toggles heading, bullet, todo, and quote prefixes on single and multiple lines", () => {
    const h1 = applyMarkdownFormat("标题内容", 2, 2, "heading");
    expect(h1).toEqual({ value: "## 标题内容", selectionStart: 5, selectionEnd: 5 });
    const h2 = applyMarkdownFormat(h1.value, h1.selectionStart, h1.selectionEnd, "heading");
    expect(h2).toEqual({ value: "标题内容", selectionStart: 2, selectionEnd: 2 });

    const multi = "第一项\n第二项";
    const bulleted = applyMarkdownFormat(multi, 0, multi.length, "bullet");
    expect(bulleted.value).toBe("- 第一项\n- 第二项");
    expect(applyMarkdownFormat(bulleted.value, bulleted.selectionStart, bulleted.selectionEnd, "bullet").value).toBe(multi);

    const todos = applyMarkdownFormat(multi, 0, multi.length, "todo");
    expect(todos.value).toBe("- [ ] 第一项\n- [ ] 第二项");
    expect(applyMarkdownFormat(todos.value, todos.selectionStart, todos.selectionEnd, "todo").value).toBe(multi);

    const quoted = applyMarkdownFormat(multi, 0, multi.length, "quote");
    expect(quoted.value).toBe("> 第一项\n> 第二项");
    expect(applyMarkdownFormat(quoted.value, quoted.selectionStart, quoted.selectionEnd, "quote").value).toBe(multi);
  });

  it("uses inline code for single-line/empty selections and fenced blocks for multi-line selections", () => {
    const empty = applyMarkdownFormat("", 0, 0, "code");
    expect(empty).toEqual({ value: "`代码`", selectionStart: 1, selectionEnd: 3 });

    const inline = applyMarkdownFormat("run npm test", 4, 12, "code");
    expect(inline).toEqual({ value: "run `npm test`", selectionStart: 5, selectionEnd: 13 });

    const multi = "const a = 1;\nconst b = 2;";
    const fenced = applyMarkdownFormat(multi, 0, multi.length, "code");
    expect(fenced).toEqual({
      value: "```\nconst a = 1;\nconst b = 2;\n```",
      selectionStart: 4,
      selectionEnd: 4 + multi.length,
    });
  });

  it("formats links for empty selection, plain text selection, and URL selection", () => {
    const empty = applyMarkdownFormat("", 0, 0, "link");
    expect(empty).toEqual({ value: "[链接文字](https://)", selectionStart: 1, selectionEnd: 5 });

    const text = applyMarkdownFormat("点击官网", 2, 4, "link");
    expect(text).toEqual({ value: "点击[官网](https://)", selectionStart: 7, selectionEnd: 15 });

    const url = applyMarkdownFormat("https://example.com", 0, 19, "link");
    expect(url).toEqual({
      value: "[链接说明](https://example.com)",
      selectionStart: 1,
      selectionEnd: 5,
    });
  });

  it("keeps original value when formatting would exceed maxLength", () => {
    const res = applyMarkdownFormat("12345", 0, 5, "bold", 7);
    expect(res).toEqual({ value: "12345", selectionStart: 0, selectionEnd: 5 });
  });
});
