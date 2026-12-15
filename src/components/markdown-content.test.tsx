import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarkdownContent } from "./markdown-content";

function show(content: string) {
  return render(<MarkdownContent content={content} className="preview" />).container;
}

describe("MarkdownContent", () => {
  it("renders all heading levels, soft breaks, paragraphs and quotes", () => {
    const titles = Array.from({ length: 6 }, (_, i) => "#".repeat(i + 1) + " 标题");
    const root = show([...titles, "一", "二", "", "三", "> 四", "> 五"].join("\r\n"));
    expect(root.firstElementChild).toHaveClass("md-content", "preview");
    for (let level = 1; level <= 6; level++) {
      expect(screen.getByRole("heading", { level, name: "标题" })).toBeInTheDocument();
    }
    expect(root.querySelectorAll("p")).toHaveLength(2);
    expect(root.querySelector("p br")).toBeInTheDocument();
    expect(root.querySelector("blockquote")).toHaveTextContent("四五");
    expect(root.querySelector("blockquote br")).toBeInTheDocument();
  });

  it("groups list items and renders read-only tasks and dividers", () => {
    const root = show("- a\n* b\n+ c\n3. d\n4. e\n---\n- [ ] todo\n- [x] done\n- [X] ok\n***\n___");
    expect(root.querySelectorAll("ul:first-child li")).toHaveLength(3);
    expect(root.querySelector("ol")).toHaveAttribute("start", "3");
    expect(root.querySelectorAll("ol li")).toHaveLength(2);
    expect(screen.getAllByRole("separator")).toHaveLength(3);
    expect(screen.getByRole("checkbox", { name: "todo" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "done" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "ok" })).toBeChecked();
    for (const box of screen.getAllByRole("checkbox")) expect(box).toBeDisabled();
  });

  it("keeps fenced code literal through a matching fence or end of input", () => {
    const code = "  **text**\n\n[a](https://example.com)\n```";
    const root = show("````ts\n" + code + "\n````\n正文\n~~~\n# raw\n  end");
    const blocks = root.querySelectorAll("pre > code");
    expect(blocks[0]).toHaveClass("language-ts");
    expect(blocks[0].textContent).toBe(code);
    expect(blocks[1].textContent).toBe("# raw\n  end");
    expect(root.querySelector("p")).toHaveTextContent("正文");
    expect(root.querySelector("strong, a, h1")).toBeNull();
  });

  it("formats emphasis without interpreting inline code", () => {
    const literal = "**text** [a](https://example.com)";
    const root = show("**甲** __乙__ *丙* ~~丁~~ `" + literal + "`");
    expect([...root.querySelectorAll("strong")].map(node => node.textContent)).toEqual(["甲", "乙"]);
    expect(root.querySelector("em")).toHaveTextContent("丙");
    expect(root.querySelector("del")).toHaveTextContent("丁");
    expect(root.querySelector("code")?.textContent).toBe(literal);
    expect(root.querySelector("a")).toBeNull();
  });

  it.each(["https://example.com/a(b)", "http://example.com"])("opens %s safely", url => {
    show(`[文档](${url})`);
    const link = screen.getByRole("link", { name: "文档" });
    expect(link).toHaveAttribute("href", url);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it.each(["javascript:alert(1)", "data:text/html,hello", "vbscript:msgbox(1)", "//example.com"])(
    "keeps unsafe or relative destinations literal (%s)", url => {
      const raw = `[a](${url})`;
      const root = show(raw);
      expect(root.textContent).toBe(raw);
      expect(root.querySelector("a")).toBeNull();
    },
  );

  it("displays raw HTML as plain text", () => {
    const raw = "<script>alert(1)</script> <img src=x onerror=alert(1)> <iframe></iframe>";
    const root = show(raw);
    expect(root.textContent).toBe(raw);
    expect(root.querySelector("script, img, iframe")).toBeNull();
  });

  it.each(["", " \t\n "])("renders an empty container for %j", content => {
    expect(show(content).firstElementChild).toBeEmptyDOMElement();
  });
});
