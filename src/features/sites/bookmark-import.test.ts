// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { importChunks, parseBookmarkFile } from "./bookmark-import";

it("keeps good links when a normalized URL exceeds the storage limit", () => {
  const text = JSON.stringify({ roots: { bookmark_bar: { children: [
    { type: "url", url: "https://example.test/" + "汉".repeat(600), name: "太长" },
    { type: "url", url: "https://example.test/good", name: "可\0用" },
  ] } } });
  const preview = parseBookmarkFile("Bookmarks", text);
  expect(preview).toMatchObject({ valid: 1, invalid: 1, entries: [{ title: "可用" }] });
});

it("explains which file to choose when a full backup is selected", () => {
  expect(() => parseBookmarkFile("backup.json", JSON.stringify({ version: 2, bookmarks: [] }))).toThrow("完整备份");
});

it("chunks long UTF-8 metadata by bytes as well as the action count limit without losing order", () => {
  const entries = Array.from({ length: 401 }, (_, i) => ({
    folderPath: ["分类"], title: String(i), url: "https://example.test/" + i,
    summary: "文".repeat(500), faviconUrl: "https://example.test/" + "x".repeat(1900),
    coverUrl: "https://example.test/" + "y".repeat(1900),
  }));
  const chunks = Array.from(importChunks(entries));
  expect(chunks[0].length).toBeLessThan(200);
  expect(chunks.flat()).toEqual(entries);
  for (const chunk of chunks) expect(Buffer.byteLength(JSON.stringify(chunk))).toBeLessThanOrEqual(768 * 1024);
  const short = entries.map(({ title, folderPath, url }) => ({ title, folderPath, url }));
  expect(Array.from(importChunks(short), chunk => chunk.length)).toEqual([200, 200, 1]);
});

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
