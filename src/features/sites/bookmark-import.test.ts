// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { parseBookmarkFile } from "./bookmark-import";

describe("parseBookmarkFile HTML root unwrapping", () => {
  it("unwraps top-level browser root folders by PERSONAL_TOOLBAR_FOLDER attribute and common root names", () => {
    const html = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<DL><p>
  <DT><H3 PERSONAL_TOOLBAR_FOLDER="true">书签栏</H3>
  <DL><p>
    <DT><A HREF="https://example.com/root-link">顶层直属</A>
    <DT><H3>AI 工具</H3>
    <DL><p>
      <DT><A HREF="https://example.com/ai">AI 站</A>
    </DL><p>
  </DL><p>
  <DT><H3>Bookmarks Bar</H3>
  <DL><p>
    <DT><H3>Design</H3>
    <DL><p>
      <DT><A HREF="https://example.com/design">Design Site</A>
    </DL><p>
  </DL><p>
  <DT><H3>收藏夹栏</H3>
  <DL><p>
    <DT><A HREF="https://example.com/edge">Edge Link</A>
  </DL><p>
  <DT><H3>其他书签</H3>
  <DL><p>
    <DT><H3>阅读</H3>
    <DL><p>
      <DT><A HREF="https://example.com/read">Read</A>
    </DL><p>
  </DL><p>
</DL><p>`;

    const preview = parseBookmarkFile("bookmarks.html", html);

    expect(preview.folders).toBe(3);
    expect(preview.entries).toEqual([
      { folderPath: [], title: "顶层直属", url: "https://example.com/root-link" },
      { folderPath: ["AI 工具"], title: "AI 站", url: "https://example.com/ai" },
      { folderPath: ["Design"], title: "Design Site", url: "https://example.com/design" },
      { folderPath: [], title: "Edge Link", url: "https://example.com/edge" },
      { folderPath: ["阅读"], title: "Read", url: "https://example.com/read" },
    ]);
  });

  it("unwraps a custom-named top-level folder when PERSONAL_TOOLBAR_FOLDER=true", () => {
    const html = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<DL><p>
  <DT><H3 PERSONAL_TOOLBAR_FOLDER="TRUE">Custom Toolbar</H3>
  <DL><p>
    <DT><A HREF="https://example.com/a">A</A>
  </DL><p>
</DL><p>`;

    const preview = parseBookmarkFile("bookmarks.html", html);

    expect(preview.folders).toBe(0);
    expect(preview.entries).toEqual([
      { folderPath: [], title: "A", url: "https://example.com/a" },
    ]);
  });

  it("preserves nested subfolders that share browser root names when depth > 0", () => {
    const html = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<DL><p>
  <DT><H3 PERSONAL_TOOLBAR_FOLDER="true">书签栏</H3>
  <DL><p>
    <DT><H3>工作</H3>
    <DL><p>
      <DT><H3>书签栏</H3>
      <DL><p>
        <DT><A HREF="https://example.com/work-bar">工作常用</A>
      </DL><p>
      <DT><H3>Other Bookmarks</H3>
      <DL><p>
        <DT><A HREF="https://example.com/work-other">工作其他</A>
      </DL><p>
    </DL><p>
  </DL><p>
</DL><p>`;

    const preview = parseBookmarkFile("bookmarks.html", html);

    expect(preview.folders).toBe(3);
    expect(preview.entries).toEqual([
      { folderPath: ["工作", "书签栏"], title: "工作常用", url: "https://example.com/work-bar" },
      {
        folderPath: ["工作", "Other Bookmarks"],
        title: "工作其他",
        url: "https://example.com/work-other",
      },
    ]);
  });
});
