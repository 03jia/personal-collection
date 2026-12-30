import { collectionKindMeta, type CollectionKind } from "@/lib/kinds";
import { listReturnPath } from "@/lib/return-path";
import type { Folder, SortKey } from "@/server/db/bookmarks";
import { UNFILED, collectSubtreeIds } from "./folders";

export type CollectionQuery = {
  kind: CollectionKind;
  folderIds: string[] | null;
  unfiled: boolean;
  tag: string | null;
  q: string;
  sort: SortKey;
  partialOnly?: boolean;
};

export function collectionCacheKey(userId: string, query: CollectionQuery): string {
  return JSON.stringify([userId, query]);
}

export type CollectionUrlState = {
  folder: string | null;
  tag: string | null;
  q: string;
  sort: SortKey;
  tab?: "library" | "discover";
  partialOnly?: boolean;
  /** 网站与术语「全部」列表；与墙视图（根目录）区分，只在未选文件夹时生效。 */
  all?: boolean;
  /** 术语卡包内的平铺视图。 */
  flat?: boolean;
};

type ParamsInput =
  | { get(name: string): string | null }
  | Record<string, string | string[] | undefined>;

const SITE_SORTS: SortKey[] = ["recent", "oldest", "title"];
const SKILL_SORTS: SortKey[] = ["updated", "recent", "installs", "title"];
const PROMPT_SORTS: SortKey[] = ["updated", "recent", "oldest", "title"];
const TERM_SORTS: SortKey[] = ["updated", "recent", "oldest", "title"];
const SORTS = { site: SITE_SORTS, skill: SKILL_SORTS, prompt: PROMPT_SORTS, term: TERM_SORTS };
const TABS = ["library", "discover"] as const;

function defaultSort(kind: CollectionKind): SortKey {
  return kind === "site" ? "recent" : "updated";
}

function validSort(kind: CollectionKind, sort: string | undefined): SortKey {
  return SORTS[kind].find(key => key === sort) ?? defaultSort(kind);
}

function read(params: ParamsInput, key: string): string | undefined {
  if (typeof (params as { get?: unknown }).get === "function") {
    return (params as { get(name: string): string | null }).get(key) ?? undefined;
  }
  const value = (params as Record<string, string | string[] | undefined>)[key];
  return Array.isArray(value) ? value[0] : value;
}

export function parseCollectionUrlState(
  params: ParamsInput,
  kind: CollectionKind,
): CollectionUrlState {
  const rawFolder = read(params, "folder")?.trim();
  const folder = rawFolder ? (rawFolder === "unfiled" ? UNFILED : rawFolder) : null;

  const rawTag = read(params, "tag")?.trim() ?? "";
  const tag = rawTag && rawTag.length <= 20 ? rawTag : null;

  const q = (read(params, "q") ?? "").trim().slice(0, 120);

  const sort = validSort(kind, read(params, "sort"));

  const state: CollectionUrlState = { folder, tag, q, sort };

  if (kind === "skill") {
    const tab = read(params, "tab");
    if (tab && (TABS as readonly string[]).includes(tab)) {
      state.tab = tab as "library" | "discover";
    }
    if (read(params, "partial") === "1") state.partialOnly = true;
  }

  if ((kind === "site" || kind === "term") && !folder && read(params, "all") === "1") state.all = true;

  if (kind === "term" && folder && read(params, "view") === "list") state.flat = true;
  return state;
}

export function serializeCollectionUrlState(
  state: CollectionUrlState,
  kind: CollectionKind,
): string {
  const params = new URLSearchParams();

  if (kind === "skill" && state.tab) params.set("tab", state.tab);
  if (state.folder) {
    params.set("folder", state.folder === UNFILED ? "unfiled" : state.folder);
  }
  if (state.tag) params.set("tag", state.tag);
  if (state.q) params.set("q", state.q);
  const sort = validSort(kind, state.sort);
  if (sort !== defaultSort(kind)) params.set("sort", sort);
  if (kind === "skill" && state.partialOnly) params.set("partial", "1");
  if ((kind === "site" || kind === "term") && state.all && !state.folder) params.set("all", "1");

  if (kind === "term" && state.folder && state.flat) params.set("view", "list");
  const query = params.toString();
  return query ? `?${query}` : "";
}

export function collectionReturnPath(params: ParamsInput, kind: CollectionKind) {
  const query = serializeCollectionUrlState(parseCollectionUrlState(params, kind), kind);
  return listReturnPath(collectionKindMeta[kind].route, query);
}

export function toCollectionQuery(
  state: CollectionUrlState,
  folders: Folder[],
  kind: CollectionKind,
): CollectionQuery {
  const q = state.q.trim();
  let folderIds: string[] | null = null;
  if (state.folder && state.folder !== UNFILED) {
    folderIds =
      kind === "term" || q || state.tag
        ? [...collectSubtreeIds(folders, state.folder)]
        : [state.folder];
  }

  const base: CollectionQuery = {
    kind,
    folderIds,
    unfiled: state.folder === UNFILED,
    tag: state.tag,
    q,
    sort: validSort(kind, state.sort),
  };

  return kind === "skill"
    ? { ...base, partialOnly: state.partialOnly ?? false }
    : base;
}
