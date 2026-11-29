import { describe, expect, it } from "vitest";
import { parseMemoUrlState, serializeMemoUrlState, toMemoQuery } from "./url-state";

describe("memo URL state", () => {
  it("uses inbox defaults and takes the first array value", () => {
    expect(parseMemoUrlState({})).toEqual({ view: "inbox", q: "" });
    expect(parseMemoUrlState({ view: ["done", "all"], tag: [" 待办 ", "阅读"] })).toEqual({ view: "done", q: "", tag: "待办" });
  });

  it("drops invalid values, validates leap days and caps URL search length", () => {
    expect(parseMemoUrlState({ view: "other", tag: "字".repeat(21), q: "x".repeat(121), date: "2026-02-29" }))
      .toEqual({ view: "inbox", q: "x".repeat(120) });
    expect(parseMemoUrlState({ date: "2024-02-29" }).date).toBe("2024-02-29");
    for (const date of ["invalid", "2026-13-01", "2026-04-31", "0000-01-01"]) {
      expect(parseMemoUrlState({ date }).date).toBeUndefined();
    }
    expect(parseMemoUrlState({ view: "today", date: "2026-11-28" }).date).toBeUndefined();
  });

  it("omits defaults, orders parameters and round-trips Chinese and reserved characters", () => {
    expect(serializeMemoUrlState({ view: "inbox", q: "" })).toBe("");
    const state = { view: "all" as const, tag: "待办 & 阅读", q: "正文/链接", date: "2026-11-28" };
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
