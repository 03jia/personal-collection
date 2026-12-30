import { and, asc, desc, eq, inArray, isNull, lte, or, sql, type SQL } from "drizzle-orm";
import { COLLECTION_MEMORY_LIMIT, SITE_PREVIEW_SIZE, isCollectionKind, type CollectionKind } from "@/lib/kinds";
import { getDb, type Db } from "./client";
import { boundedDataset } from "./dataset";
import { bookmarks, folders } from "./schema";

export type { Folder } from "./folders";
export { importBookmarks } from "./bookmark-import";

export type Bookmark = {
  id: string;
  kind: CollectionKind;
  externalId: string | null;
  folderId: string | null;
  url: string;
  title: string;
  summary: string | null;
  note: string | null;
  tags: string[];
  siteName: string | null;
  faviconUrl: string | null;
  coverUrl: string | null;
  meta: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
};

export function listBookmarkProjection(row: Bookmark & { userId?: string }): Bookmark {
  const bookmark = { ...row, meta: { ...row.meta } };
  delete bookmark.userId;
  delete bookmark.meta.skillMd;
  return bookmark;
}

export type SortKey = "recent" | "oldest" | "title" | "updated" | "installs";

export type ListInput = {
  userId: string;
  kind: CollectionKind;
  folderIds?: string[] | null;
  unfiled?: boolean;
  tag?: string | null;
  q?: string | null;
  sort?: SortKey;
  partialOnly?: boolean;
  limit?: number;
  offset?: number;
};

// 只有信息不完整时才写入 meta.partial: true，缺这个键的旧数据按信息完整处理。
const onlyPartial = sql`coalesce(${bookmarks.meta}->>'partial', 'false') = 'true'`;

const toBookmark = (row: Omit<typeof bookmarks.$inferSelect, "userId">): Bookmark => ({
  ...row,
  kind: row.kind as CollectionKind,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

function listConditions(input: Omit<ListInput, "limit" | "offset">): SQL[] {
  const conditions: SQL[] = [
    eq(bookmarks.userId, input.userId),
    eq(bookmarks.kind, input.kind),
  ];

  if (input.unfiled) {
    conditions.push(isNull(bookmarks.folderId));
  } else if (input.folderIds) {
    conditions.push(inArray(bookmarks.folderId, input.folderIds));
  }

  if (input.tag) conditions.push(sql`${input.tag} = any(${bookmarks.tags})`);

  if (input.partialOnly) conditions.push(onlyPartial);

  const keyword = input.q?.trim();
  if (keyword) {
    const term = `%${keyword}%`;
    const search = or(
      sql`${bookmarks.title} ilike ${term}`,
      sql`${bookmarks.summary} ilike ${term}`,
      sql`${bookmarks.note} ilike ${term}`,
      sql`${bookmarks.url} ilike ${term}`,
      sql`${bookmarks.siteName} ilike ${term}`,
      sql`${bookmarks.meta}->>'source' ilike ${term}`,
      sql`${bookmarks.meta}->>'skillId' ilike ${term}`,
      input.kind === "term" ? or(
        sql`${bookmarks.meta}->>'en' ilike ${term}`,
        sql`${bookmarks.meta}->>'whenToUse' ilike ${term}`,
        sql`${bookmarks.meta}->>'caution' ilike ${term}`,
        sql`${bookmarks.meta}->>'example' ilike ${term}`,
        sql`coalesce(${bookmarks.meta}->>'aliases', '') ilike ${term}`,
        sql`coalesce(${bookmarks.meta}->>'related', '') ilike ${term}`,
      ) : undefined,
      sql`exists (select 1 from unnest(${bookmarks.tags}) as tag where tag ilike ${term})`,
    );
    if (search) conditions.push(search);
  }

  return conditions;
}

function orderBy(sort?: SortKey): SQL[] {
  switch (sort) {
    case "oldest":
      return [asc(bookmarks.createdAt), asc(bookmarks.id)];
    case "title":
      return [asc(bookmarks.title), asc(bookmarks.id)];
    case "updated":
      return [desc(bookmarks.updatedAt), desc(bookmarks.id)];
    case "installs":
      return [
        desc(sql`coalesce((${bookmarks.meta}->>'installs')::int, -1)`),
        desc(bookmarks.id),
      ];
    default:
      return [desc(bookmarks.createdAt), desc(bookmarks.id)];
  }
}

const listFields = {
  id: bookmarks.id,
  kind: bookmarks.kind,
  externalId: bookmarks.externalId,
  folderId: bookmarks.folderId,
  url: bookmarks.url,
  title: bookmarks.title,
  summary: bookmarks.summary,
  note: bookmarks.note,
  tags: bookmarks.tags,
  siteName: bookmarks.siteName,
  faviconUrl: bookmarks.faviconUrl,
  coverUrl: bookmarks.coverUrl,
  meta: sql`${bookmarks.meta} - 'skillMd'`.mapWith(bookmarks.meta),
  createdAt: bookmarks.createdAt,
  updatedAt: bookmarks.updatedAt,
};

export async function listBookmarks(input: ListInput): Promise<Bookmark[]> {
  const base = getDb()
    .select(listFields)
    .from(bookmarks)
    .where(and(...listConditions(input)))
    .orderBy(...orderBy(input.sort));

  const rows = input.limit
    ? await base.limit(input.limit).offset(input.offset ?? 0)
    : await base;

  return rows.map(toBookmark);
}

export type SitePreview = Pick<Bookmark,
  "id" | "folderId" | "title" | "url" | "siteName" | "faviconUrl" | "coverUrl">;

/** 每个根目录和未分类各取前几项，只返回袋口显示的字段。 */
export async function listSitePreviews(userId: string, roots: string[], sort: SortKey): Promise<SitePreview[]> {
  const db = getDb();
  const ordering = sql.join(orderBy(sort), sql`, `);
  const ranked = db.select({
    id: bookmarks.id,
    folderId: bookmarks.folderId,
    title: bookmarks.title,
    url: bookmarks.url,
    siteName: bookmarks.siteName,
    faviconUrl: bookmarks.faviconUrl,
    coverUrl: bookmarks.coverUrl,
    position: sql<number>`row_number() over (partition by ${bookmarks.folderId} order by ${ordering})`.as("position"),
  }).from(bookmarks).where(and(
    eq(bookmarks.userId, userId),
    eq(bookmarks.kind, "site"),
    or(isNull(bookmarks.folderId), roots.length ? inArray(bookmarks.folderId, roots) : undefined),
  )).as("ranked");
  return db.select({
    id: ranked.id, folderId: ranked.folderId, title: ranked.title, url: ranked.url,
    siteName: ranked.siteName, faviconUrl: ranked.faviconUrl, coverUrl: ranked.coverUrl,
  }).from(ranked).where(lte(ranked.position, SITE_PREVIEW_SIZE)).orderBy(asc(ranked.position));
}

export async function listCollectionDataset(
  userId: string,
  kind: CollectionKind,
): Promise<Bookmark[] | null> {
  const items = await listBookmarks({
    userId,
    kind,
    sort: "title",
    limit: COLLECTION_MEMORY_LIMIT + 1,
  });
  return boundedDataset(items, COLLECTION_MEMORY_LIMIT);
}

export async function countBookmarks(
  input: Omit<ListInput, "limit" | "offset">,
): Promise<number> {
  const rows = await getDb()
    .select({ value: sql<number>`count(*)::int` })
    .from(bookmarks)
    .where(and(...listConditions(input)));
  return rows[0]?.value ?? 0;
}

export async function countBookmarksByKind(
  userId: string,
): Promise<Record<CollectionKind, number>> {
  const rows = await getDb()
    .select({
      kind: bookmarks.kind,
      value: sql<number>`count(*)::int`,
    })
    .from(bookmarks)
    .where(eq(bookmarks.userId, userId))
    .groupBy(bookmarks.kind);
  const counts: Record<CollectionKind, number> = { site: 0, skill: 0, prompt: 0, term: 0 };
  for (const row of rows) {
    if (isCollectionKind(row.kind)) {
      counts[row.kind] = Number(row.value) || 0;
    }
  }
  return counts;
}

export async function listBookmarkIds(
  input: Omit<ListInput, "limit" | "offset">,
  limit = 5000,
): Promise<string[]> {
  const rows = await getDb()
    .select({ id: bookmarks.id })
    .from(bookmarks)
    .where(and(...listConditions(input)))
    .orderBy(...orderBy(input.sort))
    .limit(limit);
  return rows.map((row) => row.id);
}

export async function listExternalIds(
  userId: string,
  kind: CollectionKind,
): Promise<string[]> {
  const rows = await getDb()
    .select({ externalId: bookmarks.externalId })
    .from(bookmarks)
    .where(
      and(
        eq(bookmarks.userId, userId),
        eq(bookmarks.kind, kind),
        sql`${bookmarks.externalId} is not null`,
      ),
    );
  return rows
    .map((row) => row.externalId)
    .filter((value): value is string => Boolean(value));
}

export async function countPartialBookmarks(
  userId: string,
  kind: CollectionKind,
): Promise<number> {
  const rows = await getDb()
    .select({ value: sql<number>`count(*)::int` })
    .from(bookmarks)
    .where(
      and(
        eq(bookmarks.userId, userId),
        eq(bookmarks.kind, kind),
        onlyPartial,
      ),
    );
  return rows[0]?.value ?? 0;
}

export async function findBookmarkByUrl(
  userId: string,
  kind: CollectionKind,
  url: string,
): Promise<Bookmark | null> {
  const rows = await getDb()
    .select()
    .from(bookmarks)
    .where(
      and(
        eq(bookmarks.userId, userId),
        eq(bookmarks.kind, kind),
        eq(bookmarks.url, url),
      ),
    )
    .limit(1);
  return rows[0] ? toBookmark(rows[0]) : null;
}

export async function findBookmarkByExternalId(
  userId: string,
  kind: CollectionKind,
  externalId: string,
): Promise<Bookmark | null> {
  const rows = await getDb()
    .select()
    .from(bookmarks)
    .where(
      and(
        eq(bookmarks.userId, userId),
        eq(bookmarks.kind, kind),
        eq(bookmarks.externalId, externalId),
      ),
    )
    .limit(1);
  return rows[0] ? toBookmark(rows[0]) : null;
}

export async function findExistingUrls(
  userId: string,
  kind: CollectionKind,
  urls: string[],
): Promise<string[]> {
  if (urls.length === 0) return [];
  const unique = [...new Set(urls)];
  const existing: string[] = [];
  for (let index = 0; index < unique.length; index += 1000) {
    const rows = await getDb()
      .select({ url: bookmarks.url })
      .from(bookmarks)
      .where(
        and(
          eq(bookmarks.userId, userId),
          eq(bookmarks.kind, kind),
          inArray(bookmarks.url, unique.slice(index, index + 1000)),
        ),
      );
    existing.push(...rows.map((row) => row.url));
  }
  return existing;
}

export async function getBookmark(
  userId: string,
  kind: CollectionKind,
  id: string,
): Promise<Bookmark | null> {
  const rows = await getDb()
    .select()
    .from(bookmarks)
    .where(and(eq(bookmarks.id, id), eq(bookmarks.userId, userId), eq(bookmarks.kind, kind)))
    .limit(1);
  return rows[0] ? toBookmark(rows[0]) : null;
}

export async function createBookmark(input: {
  userId: string;
  kind: CollectionKind;
  externalId: string | null;
  folderId: string | null;
  url: string;
  title: string;
  summary: string | null;
  note: string | null;
  tags: string[];
  siteName: string | null;
  faviconUrl: string | null;
  coverUrl: string | null;
  meta: Record<string, unknown>;
}): Promise<Bookmark> {
  const rows = await getDb().insert(bookmarks).values(input).returning(listFields);
  return toBookmark(rows[0]);
}

type EditableFields = Pick<Bookmark, "folderId" | "tags" | "note"> &
  Partial<Pick<Bookmark, "title" | "summary" | "siteName" | "faviconUrl" | "coverUrl">>;

function matchesFields(fields: EditableFields) {
  return and(
    fields.folderId === null ? isNull(bookmarks.folderId) : eq(bookmarks.folderId, fields.folderId),
    eq(bookmarks.tags, fields.tags),
    fields.note === null ? isNull(bookmarks.note) : eq(bookmarks.note, fields.note),
    fields.title === undefined ? undefined : eq(bookmarks.title, fields.title),
    ...(["summary", "siteName", "faviconUrl", "coverUrl"] as const).map(key => {
      const value = fields[key];
      if (value === undefined) return undefined;
      return value === null ? isNull(bookmarks[key]) : eq(bookmarks[key], value);
    }),
  );
}

export async function updateBookmark(
  userId: string,
  kind: CollectionKind,
  id: string,
  input: EditableFields & { externalId?: string | null; meta?: Bookmark["meta"]; original?: EditableFields },
): Promise<Bookmark | null> {
  const { original, ...changes } = input;
  const rows = await getDb()
    .update(bookmarks)
    .set({ ...changes, updatedAt: new Date() })
    .where(and(
      eq(bookmarks.id, id), eq(bookmarks.userId, userId), eq(bookmarks.kind, kind),
      // 单条 SQL 内比较，允许上次已经写入、但响应丢失时重试同一份内容。
      original && or(matchesFields(original), matchesFields(changes)),
    ))
    .returning(listFields);
  return rows[0] ? toBookmark(rows[0]) : null;
}

// 抓取可能耗时数秒，期间用户可能已改备注、标签或移动文件夹。
export async function refreshSkillMetadata(
  userId: string,
  id: string,
  { title, summary, meta }: Pick<Bookmark, "title" | "summary" | "meta">,
): Promise<Bookmark | null> {
  const rows = await getDb()
    .update(bookmarks)
    .set({ title, summary, meta, updatedAt: new Date() })
    .where(and(eq(bookmarks.id, id), eq(bookmarks.userId, userId), eq(bookmarks.kind, "skill")))
    .returning(listFields);
  return rows[0] ? toBookmark(rows[0]) : null;
}

export async function deleteBookmarks(
  userId: string,
  kind: CollectionKind,
  ids: string[],
): Promise<number> {
  if (ids.length === 0) return 0;
  const rows = await getDb()
    .delete(bookmarks)
    .where(and(eq(bookmarks.userId, userId), eq(bookmarks.kind, kind), inArray(bookmarks.id, ids)))
    .returning({ id: bookmarks.id });
  return rows.length;
}

export async function moveBookmarks(
  userId: string,
  kind: CollectionKind,
  ids: string[],
  folderId: string | null,
): Promise<number> {
  if (ids.length === 0) return 0;
  const rows = await getDb()
    .update(bookmarks)
    .set({ folderId, updatedAt: new Date() })
    .where(
      and(
        eq(bookmarks.userId, userId),
        eq(bookmarks.kind, kind),
        inArray(bookmarks.id, ids),
      ),
    )
    .returning({ id: bookmarks.id });
  return rows.length;
}


export type ExportedFolder = {
  id: string;
  kind: CollectionKind;
  name: string;
  parentId: string | null;
  position: number;
};

export type CollectionExport = {
  folders: ExportedFolder[];
  bookmarks: Bookmark[];
};

export async function exportCollection(
  userId: string,
  kind?: CollectionKind,
  db: Pick<Db, "select"> = getDb(),
): Promise<CollectionExport> {
  const folderRows = await db
    .select({
      id: folders.id,
      kind: folders.kind,
      name: folders.name,
      parentId: folders.parentId,
      position: folders.position,
    })
    .from(folders)
    .where(and(eq(folders.userId, userId), kind ? eq(folders.kind, kind) : undefined))
    .orderBy(asc(folders.kind), asc(folders.position), asc(folders.name));
  const bookmarkRows = await db
    .select()
    .from(bookmarks)
    .where(and(eq(bookmarks.userId, userId), kind ? eq(bookmarks.kind, kind) : undefined))
    .orderBy(asc(bookmarks.kind), asc(bookmarks.createdAt), asc(bookmarks.id));

  return {
    folders: folderRows.map((row) => ({ ...row, kind: row.kind as CollectionKind })),
    bookmarks: bookmarkRows.map(toBookmark),
  };
}

