import { describe, expect, it } from "vitest";
import type { Folder } from "@/server/db/bookmarks";
import { UNFILED } from "./folders";
import {
  collectionCacheKey,
  collectionReturnPath,
  parseCollectionUrlState,
  serializeCollectionUrlState,
  toCollectionQuery,
} from "./url-state";

const folders: Folder[] = [
  { id: "root", name: "项目", parentId: null, position: 0, count: 2 },
  { id: "child", name: "设计", parentId: "root", position: 0, count: 1 },
  { id: "other", name: "资料", parentId: null, position: 1, count: 0 },
];

it("keeps the requested collection and known filters as complete parameters after sign-in", () => {
  expect(collectionReturnPath({ folder: "web", view: "list", q: "grid", next: "/me" }, "term"))
    .toBe("/ai/terms?folder=web&q=grid&view=list");
  expect(collectionReturnPath({ q: "摘要", next: "/me" }, "prompt"))
    .toBe("/ai/prompts?q=" + encodeURIComponent("摘要"));
  expect(collectionReturnPath({ tab: "library", partial: "1" }, "skill")).toBe("/ai/skills?tab=library&partial=1");
  expect(collectionReturnPath({ all: "1", q: "读".repeat(100), sort: "title" }, "site"))
    .toBe("/sites?sort=title&all=1");
});

describe("collectionCacheKey", () => {
  it("includes the owner and every query dimension without delimiter collisions", () => {
    const query = toCollectionQuery({ folder: null, tag: null, q: "", sort: "recent" }, folders, "site");
    const key = collectionCacheKey("user-a", query);
    expect(JSON.parse(key)).toEqual(["user-a", query]);
    expect(collectionCacheKey("user-b", query)).not.toBe(key);
    for (const patch of [
      { kind: "skill" as const }, { folderIds: ["root"] }, { unfiled: true },
      { tag: "tag" }, { q: "search" }, { sort: "oldest" as const }, { partialOnly: true },
    ]) {
      expect(collectionCacheKey("user-a", { ...query, ...patch })).not.toBe(key);
    }
  });
});

describe("parseCollectionUrlState", () => {
  it("returns kind-specific defaults for empty params", () => {
    expect(parseCollectionUrlState({}, "site")).toEqual({
      folder: null,
      tag: null,
      q: "",
      sort: "recent",
    });
    expect(parseCollectionUrlState({}, "skill")).toEqual({
      folder: null,
      tag: null,
      q: "",
      sort: "updated",
    });
  });

  it("maps the unfiled URL value to UNFILED", () => {
    expect(parseCollectionUrlState({ folder: "unfiled" }, "site").folder).toBe(UNFILED);
  });

  it("accepts only sorts valid for the kind", () => {
    expect(parseCollectionUrlState({ sort: "installs" }, "site").sort).toBe("recent");
    expect(parseCollectionUrlState({ sort: "installs" }, "skill").sort).toBe("installs");
  });

  it("trims tags, drops overlong tags and truncates overlong keywords", () => {
    expect(parseCollectionUrlState({ tag: " 设计 " }, "site").tag).toBe("设计");
    expect(parseCollectionUrlState({ tag: "x".repeat(21) }, "site").tag).toBeNull();
    expect(parseCollectionUrlState({ q: "x".repeat(130) }, "site").q).toHaveLength(120);
  });

  it("takes the first value from array params", () => {
    const parsed = parseCollectionUrlState(
      { folder: ["root", "other"], tag: ["设计", "资料"], sort: ["oldest", "title"] },
      "site",
    );
    expect(parsed).toMatchObject({ folder: "root", tag: "设计", sort: "oldest" });
  });
});

describe("serializeCollectionUrlState", () => {
  it("omits all default values", () => {
    expect(
      serializeCollectionUrlState(
        { folder: null, tag: null, q: "", sort: "recent" },
        "site",
      ),
    ).toBe("");
    expect(
      serializeCollectionUrlState(
        { folder: null, tag: null, q: "", sort: "updated", partialOnly: false },
        "skill",
      ),
    ).toBe("");
  });

  it("uses a fixed parameter order and encodes values", () => {
    expect(
      serializeCollectionUrlState(
        { folder: "root", tag: "设计", q: "a b", sort: "oldest" },
        "site",
      ),
    ).toBe("?folder=root&tag=%E8%AE%BE%E8%AE%A1&q=a+b&sort=oldest");

    expect(
      serializeCollectionUrlState(
        {
          folder: UNFILED,
          tag: null,
          q: "",
          sort: "updated",
          tab: "discover",
          partialOnly: true,
        },
        "skill",
      ),
    ).toBe("?tab=discover&folder=unfiled&partial=1");
  });

  it("round-trips legal input", () => {
    const serialized = serializeCollectionUrlState(
      { folder: "root", tag: "设计", q: "a b", sort: "title" },
      "site",
    );
    expect(
      serializeCollectionUrlState(parseCollectionUrlState(new URLSearchParams(serialized), "site"), "site"),
    ).toBe(serialized);
  });
});

describe("toCollectionQuery", () => {
  it("matches the previous site query shape and key order", () => {
    expect(
      JSON.stringify(
        toCollectionQuery({ folder: null, tag: null, q: "", sort: "recent" }, folders, "site"),
      ),
    ).toBe(
      JSON.stringify({
        kind: "site",
        folderIds: null,
        unfiled: false,
        tag: null,
        q: "",
        sort: "recent",
      }),
    );
  });

  it("uses the direct folder id without search or tag filters", () => {
    expect(
      toCollectionQuery({ folder: "root", tag: null, q: "", sort: "recent" }, folders, "site")
        .folderIds,
    ).toEqual(["root"]);
  });

  it("expands the subtree when searching or filtering by tag", () => {
    expect(
      toCollectionQuery({ folder: "root", tag: null, q: "设计", sort: "recent" }, folders, "site")
        .folderIds,
    ).toEqual(["root", "child"]);
    expect(
      toCollectionQuery({ folder: "root", tag: "设计", q: "", sort: "recent" }, folders, "site")
        .folderIds,
    ).toEqual(["root", "child"]);
  });

  it("marks the unfiled view", () => {
    const query = toCollectionQuery(
      { folder: UNFILED, tag: null, q: "", sort: "recent" },
      folders,
      "site",
    );
    expect(query.folderIds).toBeNull();
    expect(query.unfiled).toBe(true);
  });

  it("includes partialOnly only for skills", () => {
    expect(
      JSON.stringify(
        toCollectionQuery(
          { folder: null, tag: null, q: "", sort: "updated", partialOnly: true },
          folders,
          "skill",
        ),
      ),
    ).toBe(
      JSON.stringify({
        kind: "skill",
        folderIds: null,
        unfiled: false,
        tag: null,
        q: "",
        sort: "updated",
        partialOnly: true,
      }),
    );
    expect(
      "partialOnly" in
        toCollectionQuery({ folder: null, tag: null, q: "", sort: "recent" }, folders, "site"),
    ).toBe(false);
  });
});

describe("all list parameter", () => {
  it("parses and serializes all=1 for sites only, after the other params", () => {
    expect(parseCollectionUrlState({ all: "1" }, "site").all).toBe(true);
    expect(parseCollectionUrlState({ all: "1" }, "skill").all).toBeUndefined();
    expect(parseCollectionUrlState({ all: "1", folder: "f" }, "site").all).toBeUndefined();
    expect(
      serializeCollectionUrlState({ folder: null, tag: "设计", q: "", sort: "oldest", all: true }, "site"),
    ).toBe(`?tag=${encodeURIComponent("设计")}&sort=oldest&all=1`);
    expect(serializeCollectionUrlState({ folder: "f", tag: null, q: "", sort: "recent", all: true }, "site")).toBe("?folder=f");
  });

  it("does not change the list query or cache key", () => {
    const base = { folder: null, tag: null, q: "", sort: "recent" as const };
    expect(toCollectionQuery({ ...base, all: true }, [], "site")).toEqual(toCollectionQuery(base, [], "site"));
  });
});

describe("prompt URL state", () => {
  it.each(["updated", "recent", "oldest", "title"])("round trips %s without other kinds' filters", sort => {
    const state = parseCollectionUrlState({ sort, tab: "discover", partial: "1", all: "1" }, "prompt");
    expect(state).toEqual({ folder: null, tag: null, q: "", sort });
    const mixed = { ...state, tab: "discover" as const, partialOnly: true, all: true };
    expect(serializeCollectionUrlState(mixed, "prompt")).toBe(sort === "updated" ? "" : `?sort=${sort}`);
    expect(toCollectionQuery(mixed, folders, "prompt")).toEqual({
      kind: "prompt", folderIds: null, unfiled: false, tag: null, q: "", sort,
    });
  });

  it("defaults to updated and drops installs from URLs and queries", () => {
    const state = parseCollectionUrlState({}, "prompt");
    expect(state.sort).toBe("updated");
    expect(parseCollectionUrlState({ sort: "installs" }, "prompt")).toEqual(state);
    const invalid = { ...state, sort: "installs" as const };
    expect(serializeCollectionUrlState(invalid, "prompt")).toBe("");
    expect(toCollectionQuery(invalid, folders, "prompt").sort).toBe("updated");
  });
});

it("round-trips the term list and keeps folder and skill-only filters separate", () => {
  const state = parseCollectionUrlState({ sort: "oldest", all: "1", q: " CLS ", partial: "1" }, "term");
  expect(serializeCollectionUrlState(state, "term")).toBe("?q=CLS&sort=oldest&all=1");
  expect(serializeCollectionUrlState({ ...state, folder: "abc" }, "term")).not.toContain("all=");
  expect(parseCollectionUrlState({ sort: "installs", folder: "abc", all: "1" }, "term"))
    .toEqual({ folder: "abc", tag: null, q: "", sort: "updated" });
});

it("includes descendants and preserves the in-pack list only for terms", () => {
  const params = { folder: "root", view: "list" };
  const state = parseCollectionUrlState(params, "term");
  expect(serializeCollectionUrlState(state, "term")).toBe("?folder=root&view=list");
  expect(toCollectionQuery(state, folders, "term").folderIds).toEqual(["root", "child"]);
  for (const kind of ["site", "skill", "prompt"] as const) {
    expect(parseCollectionUrlState(params, kind).flat).toBeUndefined();
    expect(serializeCollectionUrlState(state, kind)).not.toContain("view=");
    expect(toCollectionQuery(state, folders, kind).folderIds).toEqual(["root"]);
  }
});
