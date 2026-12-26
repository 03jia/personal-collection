import { memoDayRange } from "./dates";
import { MEMO_SEARCH_MAX } from "./limits";
import type { MemoDateRange, MemoStatus, MemoViewFilter } from "./schema";
import type { MemoTagType } from "@/server/db/memos";

export type MemoUrlState = { view: MemoViewFilter; q: string; tag?: string; tagType?: MemoTagType; date?: string };
export type MemoQuery = Partial<MemoDateRange> & { status?: MemoStatus; q?: string; tag?: string; tagType?: MemoTagType };
export const DEFAULT_MEMO_URL_STATE: MemoUrlState = { view: "all", q: "" };
type Params = { get(name: string): string | null } | Record<string, string | string[] | undefined>;

export function parseMemoUrlState(params: Params): MemoUrlState {
  function read(name: string): string {
    if (typeof params.get === "function") return params.get(name) ?? "";
    const value = (params as Record<string, string | string[] | undefined>)[name];
    return (Array.isArray(value) ? value[0] : value) ?? "";
  }
  const rawView = read("view");
  const view: MemoViewFilter = rawView === "note" || rawView === "inbox" || rawView === "done" || rawView === "today" ? rawView : "all";
  const tag = read("tag").trim();
  const tagType = read("tagType");
  const scopedTag = tag && tag.length <= 20;
  const date = read("date");
  const validDate = /^[1-9]\d{3}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(`${date}T00:00:00.000Z`)) &&
    new Date(`${date}T00:00:00.000Z`).toISOString().slice(0, 10) === date;
  return {
    view, q: read("q").trim().slice(0, MEMO_SEARCH_MAX),
    ...(scopedTag ? { tag } : {}),
    ...(scopedTag && (view === "all" || view === "today") && (tagType === "note" || tagType === "todo") ? { tagType } : {}),
    ...(view !== "today" && validDate ? { date } : {}),
  };
}

export function serializeMemoUrlState(state: MemoUrlState): string {
  const params = new URLSearchParams();
  if (state.view !== "all") params.set("view", state.view);
  if (state.tag) params.set("tag", state.tag);
  if (state.tag && (state.view === "all" || state.view === "today") && state.tagType) params.set("tagType", state.tagType);
  if (state.q) params.set("q", state.q);
  if (state.date && state.view !== "today") params.set("date", state.date);
  const result = params.toString();
  return result ? `?${result}` : "";
}

export function toMemoQuery(state: MemoUrlState, dayRange?: MemoDateRange): MemoQuery {
  return {
    ...(state.view !== "all" && state.view !== "today" ? { status: state.view } : {}),
    ...(state.view === "today" ? (dayRange ?? memoDayRange()) : state.date ? memoDayRange(state.date) : {}),
    ...(state.q ? { q: state.q } : {}),
    ...(state.tag ? { tag: state.tag } : {}),
    ...(state.tag && (state.view === "all" || state.view === "today") && state.tagType ? { tagType: state.tagType } : {}),
  };
}
