import { expect, it } from "vitest";
import type { Bookmark } from "@/server/db/bookmarks";
import { filterCollection } from "./local-collection";

const term: Bookmark = {
  id: "1", url: "term://1", externalId: null, folderId: null, summary: null,
  siteName: null, faviconUrl: null, coverUrl: null, createdAt: "", updatedAt: "",
  kind: "term", note: null, title: "懒加载", tags: [], meta: {
    en: "Lazy Loading", aliases: ["延迟", "打开太慢"], whenToUse: "长列表",
    caution: "首屏", example: "照片墙", related: ["预加载"],
  },
};

const query = { kind: "term", folderIds: null, unfiled: false, tag: null, sort: "updated" } as const;

it.each(["lazy", "打开太慢", "长列表", "首屏", "照片墙", "预加载"])("finds term metadata for %s only in terms", q => {
  const records = [term, { ...term, kind: "site" as const }];
  expect(filterCollection(records, { ...query, q })).toEqual([term]);
  expect(filterCollection(records, { ...query, kind: "site", q })).toEqual([]);
});

it("ignores malformed aliases", () => {
  expect(filterCollection([{ ...term, meta: { aliases: {} } }], { ...query, q: "搜索" })).toEqual([]);
});
