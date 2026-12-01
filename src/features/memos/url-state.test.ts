import { describe, expect, it } from "vitest";
import { parseMemoUrlState, serializeMemoUrlState, toMemoQuery } from "./url-state";

describe("memo URL state", () => {
  it("round-trips the category of same-named tags in all/today and drops invalid or redundant categories", () => {
    const state = { view: "all" as const, q: "", tag: "工作", tagType: "todo" as const };
    expect(parseMemoUrlState(new URLSearchParams(serializeMemoUrlState(state)))).toEqual(state);
    expect(toMemoQuery(state)).toEqual({ tag: "工作", tagType: "todo" });
    expect(toMemoQuery({ ...state, view: "today" })).toMatchObject({ tag: "工作", tagType: "todo" });
    expect(parseMemoUrlState({ tag: "工作", tagType: "other" })).toEqual({ view: "all", q: "", tag: "工作" });
    expect(parseMemoUrlState({ tagType: "note" })).toEqual({ view: "all", q: "" });
    expect(parseMemoUrlState({ view: "note", tag: "工作", tagType: "todo" })).toEqual({ view: "note", q: "", tag: "工作" });
    expect(toMemoQuery({ ...state, view: "done" })).toEqual({ status: "done", tag: "工作" });
  });
  it("defaults to all records and round-trips the dedicated notes view", () => {
    expect(parseMemoUrlState({})).toEqual({ view: "all", q: "" });
    expect(serializeMemoUrlState({ view: "all", q: "" })).toBe("");
    const state = { view: "note" as const, q: "灵感", tag: "设计" };
    expect(parseMemoUrlState(new URLSearchParams(serializeMemoUrlState(state)))).toEqual(state);
    expect(toMemoQuery(state)).toEqual({ status: "note", q: "灵感", tag: "设计" });
    expect(parseMemoUrlState({ view: "inbox" }).view).toBe("inbox");
  });

  it("uses all-record defaults and takes the first array value", () => {
    expect(parseMemoUrlState({})).toEqual({ view: "all", q: "" });
    expect(parseMemoUrlState({ view: ["done", "all"], tag: [" 待办 ", "阅读"] })).toEqual({ view: "done", q: "", tag: "待办" });
  });

  it("drops invalid values, validates leap days and caps URL search length", () => {
    expect(parseMemoUrlState({ view: "other", tag: "字".repeat(21), q: "x".repeat(121), date: "2026-02-29" }))
      .toEqual({ view: "all", q: "x".repeat(120) });
    expect(parseMemoUrlState({ date: "2024-02-29" }).date).toBe("2024-02-29");
    for (const date of ["invalid", "2026-13-01", "2026-04-31", "0000-01-01"]) {
      expect(parseMemoUrlState({ date }).date).toBeUndefined();
    }
    expect(parseMemoUrlState({ view: "today", date: "2026-11-28" }).date).toBeUndefined();
  });

  it("omits defaults, orders parameters and round-trips Chinese and reserved characters", () => {
    expect(serializeMemoUrlState({ view: "all", q: "" })).toBe("");
    const state = { view: "note" as const, tag: "待办 & 阅读", q: "正文/链接", date: "2026-11-28" };
    const encoded = serializeMemoUrlState(state);
    expect([...new URLSearchParams(encoded).keys()]).toEqual(["view", "tag", "q", "date"]);
    expect(parseMemoUrlState(new URLSearchParams(encoded))).toEqual(state);
  });

  it("uses actual local day bounds and keeps every filter on later requests", () => {
    const state = { view: "done" as const, q: " 工作 ", tag: "待办", date: "2026-11-28" };
    const query = toMemoQuery({ ...state, q: state.q.trim() });
    expect(query).toMatchObject({ status: "done", q: "工作", tag: "待办" });
    expect(new Date(query.createdFrom!).getHours()).toBe(0);
    expect(new Date(query.createdFrom!).getDate()).toBe(28);
    const day = { createdFrom: "2026-11-28T16:00:00.000Z", createdBefore: "2026-11-29T16:00:00.000Z" };
    expect(toMemoQuery({ view: "today", q: "" }, day)).toEqual(day);
    expect(toMemoQuery({ view: "all", q: "" })).toEqual({});
  });
});
