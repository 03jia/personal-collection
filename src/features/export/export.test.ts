import { describe, expect, it } from "vitest";
import type { Bookmark, ExportedFolder } from "@/server/db/bookmarks";
import { buildBookmarksHtml, buildJsonExport, exportFilename } from "./export";

function bookmark(overrides: Partial<Bookmark> = {}): Bookmark {
  return {
    id: "b1",
    kind: "site",
    externalId: null,
    folderId: null,
    url: "https://example.com",
    title: "Example",
    summary: null,
    note: null,
    tags: [],
    siteName: null,
    faviconUrl: null,
    coverUrl: null,
    meta: {},
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function folder(overrides: Partial<ExportedFolder> = {}): ExportedFolder {
  return {
    id: "f1",
    kind: "site",
    name: "设计",
    parentId: null,
    position: 0,
    ...overrides,
  };
}

const exportedAt = new Date("2026-11-13T02:00:00.000Z");

describe("buildJsonExport", () => {
  it("包含版本、导出时间、邮箱与两类收藏，且不包含内部 userId", () => {
    const raw = buildJsonExport({
      email: "me@example.com",
      folders: [folder(), folder({ id: "f2", kind: "skill", name: "UI" })],
      bookmarks: [
        bookmark({ tags: ["工具"], note: "备注" }),
        bookmark({ id: "s1", kind: "skill", externalId: "mattpocock/skills", folderId: "f2" }),
      ],
      exportedAt,
    });
    const data = JSON.parse(raw);

    expect(data.version).toBe(1);
    expect(data.exportedAt).toBe("2026-11-13T02:00:00.000Z");
    expect(data.user).toEqual({ email: "me@example.com" });
    expect(data.folders).toHaveLength(2);
    expect(data.bookmarks).toHaveLength(2);
    expect(data.bookmarks[0].tags).toEqual(["工具"]);
    expect(data.bookmarks[1].externalId).toBe("mattpocock/skills");
    expect(raw).not.toContain("userId");
  });
});

describe("buildBookmarksHtml", () => {
  it("按文件夹层级输出书签，并跳过 Skills", () => {
    const html = buildBookmarksHtml({
      email: "me@example.com",
      folders: [folder({ name: "设计" }), folder({ id: "f2", parentId: "f1", name: "配色" })],
      bookmarks: [
        bookmark({ id: "a", title: "根级", url: "https://root.example" }),
        bookmark({ id: "b", title: "子级", url: "https://child.example", folderId: "f2" }),
        bookmark({ id: "c", kind: "skill", title: "Skill", url: "https://skills.sh/x" }),
      ],
      exportedAt,
    });

    expect(html).toContain("<!DOCTYPE NETSCAPE-Bookmark-file-1>");
    expect(html).toContain("<H3>设计</H3>");
    expect(html).toContain("<H3>配色</H3>");
    expect(html).toContain('<A HREF="https://root.example" ADD_DATE="1767225600">根级</A>');
    expect(html).toContain('<A HREF="https://child.example" ADD_DATE="1767225600">子级</A>');
    expect(html).not.toContain("skills.sh");

    const designAt = html.indexOf("<H3>设计</H3>");
    const colorAt = html.indexOf("<H3>配色</H3>");
    expect(colorAt).toBeGreaterThan(designAt);
  });

  it("转义标题与网址中的 HTML 特殊字符", () => {
    const html = buildBookmarksHtml({
      email: "me@example.com",
      folders: [folder({ name: 'A & B <"x">' })],
      bookmarks: [
        bookmark({
          title: '<script>alert("x")</script>',
          url: "https://example.com/?a=1&b=2&c='",
        }),
      ],
      exportedAt,
    });

    expect(html).toContain("<H3>A &amp; B &lt;&quot;x&quot;&gt;</H3>");
    expect(html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
    expect(html).toContain('HREF="https://example.com/?a=1&amp;b=2&amp;c=&#39;"');
    expect(html).not.toContain("<script>");
    expect(html).toContain("&#39;");
  });
});

describe("exportFilename", () => {
  it("使用日期与格式作为文件名", () => {
    expect(exportFilename("json", exportedAt)).toBe("collection-2026-11-13.json");
    expect(exportFilename("html", exportedAt)).toBe("collection-2026-11-13.html");
  });
});
