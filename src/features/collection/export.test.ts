import { describe, expect, it } from "vitest";
import type { Bookmark, Folder } from "@/server/db/bookmarks";
import { buildJsonExport, buildNetscapeHtml } from "./export";

function bookmark(overrides: Partial<Bookmark>): Bookmark {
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
    archived: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function folder(overrides: Partial<Folder>): Folder {
  return {
    id: "f1",
    name: "设计",
    parentId: null,
    position: 0,
    count: 0,
    ...overrides,
  };
}

describe("buildNetscapeHtml", () => {
  it("keeps folder nesting and escapes titles", () => {
    const html = buildNetscapeHtml(
      [bookmark({ folderId: "f2", title: "A <B> & C" })],
      [
        folder({ id: "f1", name: "工作" }),
        folder({ id: "f2", name: "设计", parentId: "f1" }),
      ],
    );

    expect(html).toContain("<DT><H3>工作</H3>");
    expect(html).toContain("<DT><H3>设计</H3>");
    expect(html).toContain("A &lt;B&gt; &amp; C");
    expect(html.indexOf("工作")).toBeLessThan(html.indexOf("设计"));
  });

  it("exports unfiled bookmarks at the root", () => {
    const html = buildNetscapeHtml([bookmark({ url: "https://a.test/?x=1&y=2" })], []);
    expect(html).toContain('HREF="https://a.test/?x=1&amp;y=2"');
  });
});

describe("buildJsonExport", () => {
  it("includes notes, tags, archive state and folder path", () => {
    const json = JSON.parse(
      buildJsonExport(
        "site",
        [
          bookmark({
            folderId: "f2",
            note: "稍后读",
            tags: ["设计", "工具"],
            archived: true,
          }),
        ],
        [
          folder({ id: "f1", name: "工作" }),
          folder({ id: "f2", name: "设计", parentId: "f1" }),
        ],
      ),
    );

    expect(json.kind).toBe("site");
    expect(json.bookmarks[0]).toMatchObject({
      note: "稍后读",
      tags: ["设计", "工具"],
      archived: true,
      folderPath: ["工作", "设计"],
    });
  });
});
