import { and, asc, desc, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import type { CollectionKind } from "@/lib/kinds";
import { getDb } from "./client";
import { bookmarks, folders } from "./schema";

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
  archived: boolean;
  createdAt: string;
  updatedAt: string;
};

export type Folder = {
  id: string;
  name: string;
  parentId: string | null;
  position: number;
  count: number;
};

export type SortKey = "recent" | "oldest" | "title";

export type ListInput = {
  userId: string;
  kind: CollectionKind;
  archived: boolean;
  folderIds?: string[] | null;
  unfiled?: boolean;
  tag?: string | null;
  q?: string | null;
  sort?: SortKey;
};

const toBookmark = (row: typeof bookmarks.$inferSelect): Bookmark => ({
  ...row,
  kind: row.kind as CollectionKind,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

export async function listBookmarks(input: ListInput): Promise<Bookmark[]> {
  const conditions: SQL[] = [
    eq(bookmarks.userId, input.userId),
    eq(bookmarks.kind, input.kind),
    eq(bookmarks.archived, input.archived),
  ];

  if (input.unfiled) {
    conditions.push(isNull(bookmarks.folderId));
  } else if (input.folderIds) {
    conditions.push(inArray(bookmarks.folderId, input.folderIds));
  }

  if (input.tag) conditions.push(sql`${input.tag} = any(${bookmarks.tags})`);

  const keyword = input.q?.trim();
  if (keyword) {
    const term = `%${keyword}%`;
    const search = or(
      sql`${bookmarks.title} ilike ${term}`,
      sql`${bookmarks.summary} ilike ${term}`,
      sql`${bookmarks.note} ilike ${term}`,
      sql`${bookmarks.url} ilike ${term}`,
      sql`exists (select 1 from unnest(${bookmarks.tags}) as tag where tag ilike ${term})`,
    );
    if (search) conditions.push(search);
  }

  const order =
    input.sort === "oldest"
      ? asc(bookmarks.createdAt)
      : input.sort === "title"
        ? asc(bookmarks.title)
        : desc(bookmarks.createdAt);

  const rows = await getDb()
    .select()
    .from(bookmarks)
    .where(and(...conditions))
    .orderBy(order);

  return rows.map(toBookmark);
}

export async function listFolders(userId: string, kind: CollectionKind): Promise<Folder[]> {
  const db = getDb();
  const rows = await db
    .select({
      id: folders.id,
      name: folders.name,
      parentId: folders.parentId,
      position: folders.position,
    })
    .from(folders)
    .where(and(eq(folders.userId, userId), eq(folders.kind, kind)))
    .orderBy(asc(folders.position), asc(folders.name));

  const directRows = await db
    .select({ folderId: bookmarks.folderId, value: sql<number>`count(*)::int` })
    .from(bookmarks)
    .where(
      and(
        eq(bookmarks.userId, userId),
        eq(bookmarks.kind, kind),
        eq(bookmarks.archived, false),
      ),
    )
    .groupBy(bookmarks.folderId);

  const direct = new Map(directRows.map((row) => [row.folderId ?? "", row.value]));
  const children = new Map<string | null, string[]>();
  for (const row of rows) {
    const list = children.get(row.parentId) ?? [];
    list.push(row.id);
    children.set(row.parentId, list);
  }

  const subtotal = new Map<string, number>();
  function total(id: string): number {
    const cached = subtotal.get(id);
    if (cached !== undefined) return cached;
    let sum = direct.get(id) ?? 0;
    for (const childId of children.get(id) ?? []) sum += total(childId);
    subtotal.set(id, sum);
    return sum;
  }

  return rows.map((row) => ({ ...row, count: total(row.id) }));
}

export async function countUnfiled(userId: string, kind: CollectionKind): Promise<number> {
  const rows = await getDb()
    .select({ value: sql<number>`count(*)::int` })
    .from(bookmarks)
    .where(
      and(
        eq(bookmarks.userId, userId),
        eq(bookmarks.kind, kind),
        eq(bookmarks.archived, false),
        isNull(bookmarks.folderId),
      ),
    );
  return rows[0]?.value ?? 0;
}

export async function countArchived(userId: string, kind: CollectionKind): Promise<number> {
  const rows = await getDb()
    .select({ value: sql<number>`count(*)::int` })
    .from(bookmarks)
    .where(
      and(
        eq(bookmarks.userId, userId),
        eq(bookmarks.kind, kind),
        eq(bookmarks.archived, true),
      ),
    );
  return rows[0]?.value ?? 0;
}

export async function listTags(
  userId: string,
  kind: CollectionKind,
): Promise<{ name: string; count: number }[]> {
  const rows = await getDb()
    .select({ name: sql<string>`tag`, count: sql<number>`count(*)::int` })
    .from(
      sql`(select unnest(${bookmarks.tags}) as tag from ${bookmarks} where ${bookmarks.userId} = ${userId} and ${bookmarks.kind} = ${kind} and ${bookmarks.archived} = false) tags`,
    )
    .groupBy(sql`tag`)
    .orderBy(sql`tag`);
  return rows;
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

export async function getBookmark(userId: string, id: string): Promise<Bookmark | null> {
  const rows = await getDb()
    .select()
    .from(bookmarks)
    .where(and(eq(bookmarks.id, id), eq(bookmarks.userId, userId)))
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
  const rows = await getDb().insert(bookmarks).values(input).returning();
  return toBookmark(rows[0]);
}

export async function updateBookmark(
  userId: string,
  id: string,
  input: {
    folderId: string | null;
    title: string;
    summary: string | null;
    note: string | null;
    tags: string[];
    siteName?: string | null;
    faviconUrl?: string | null;
    coverUrl?: string | null;
    meta?: Record<string, unknown>;
    archived?: boolean;
  },
): Promise<boolean> {
  const rows = await getDb()
    .update(bookmarks)
    .set({ ...input, updatedAt: new Date() })
    .where(and(eq(bookmarks.id, id), eq(bookmarks.userId, userId)))
    .returning({ id: bookmarks.id });
  return rows.length > 0;
}

export async function setArchived(
  userId: string,
  id: string,
  archived: boolean,
): Promise<void> {
  await getDb()
    .update(bookmarks)
    .set({ archived, updatedAt: new Date() })
    .where(and(eq(bookmarks.id, id), eq(bookmarks.userId, userId)));
}

export async function deleteBookmarks(userId: string, ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  const rows = await getDb()
    .delete(bookmarks)
    .where(and(eq(bookmarks.userId, userId), inArray(bookmarks.id, ids)))
    .returning({ id: bookmarks.id });
  return rows.length;
}

export async function createFolder(
  userId: string,
  kind: CollectionKind,
  name: string,
  parentId: string | null,
): Promise<string> {
  const db = getDb();

  if (parentId) {
    const parent = await db
      .select({ id: folders.id })
      .from(folders)
      .where(
        and(
          eq(folders.id, parentId),
          eq(folders.userId, userId),
          eq(folders.kind, kind),
        ),
      )
      .limit(1);
    if (!parent[0]) throw new Error("父文件夹不存在");
  }

  const max = await db
    .select({ value: sql<number>`coalesce(max(${folders.position}), -1)::int` })
    .from(folders)
    .where(
      and(
        eq(folders.userId, userId),
        eq(folders.kind, kind),
        parentId ? eq(folders.parentId, parentId) : isNull(folders.parentId),
      ),
    );

  const rows = await db
    .insert(folders)
    .values({ userId, kind, name, parentId, position: (max[0]?.value ?? -1) + 1 })
    .returning({ id: folders.id });
  return rows[0].id;
}

export async function folderBelongsTo(
  userId: string,
  kind: CollectionKind,
  folderId: string,
): Promise<boolean> {
  const rows = await getDb()
    .select({ id: folders.id })
    .from(folders)
    .where(
      and(
        eq(folders.id, folderId),
        eq(folders.userId, userId),
        eq(folders.kind, kind),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export async function renameFolder(userId: string, id: string, name: string): Promise<void> {
  await getDb()
    .update(folders)
    .set({ name })
    .where(and(eq(folders.id, id), eq(folders.userId, userId)));
}

export async function listFolderSubtreeIds(userId: string, id: string): Promise<string[]> {
  const rows = await getDb()
    .select({ id: folders.id, parentId: folders.parentId })
    .from(folders)
    .where(eq(folders.userId, userId));

  const children = new Map<string | null, string[]>();
  for (const row of rows) {
    const list = children.get(row.parentId) ?? [];
    list.push(row.id);
    children.set(row.parentId, list);
  }

  const result: string[] = [];
  const stack = [id];
  while (stack.length > 0) {
    const current = stack.pop()!;
    result.push(current);
    stack.push(...(children.get(current) ?? []));
  }
  return result;
}

export async function deleteFolder(userId: string, id: string): Promise<void> {
  const ids = await listFolderSubtreeIds(userId, id);
  await getDb()
    .delete(folders)
    .where(and(eq(folders.userId, userId), inArray(folders.id, ids)));
}

export async function getStats(
  userId: string,
  kind: CollectionKind,
): Promise<{ total: number; thisWeek: number }> {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - 6);

  const rows = await getDb()
    .select({
      total: sql<number>`count(*)::int`,
      thisWeek: sql<number>`count(*) filter (where ${bookmarks.createdAt} >= ${start.toISOString()})::int`,
    })
    .from(bookmarks)
    .where(
      and(
        eq(bookmarks.userId, userId),
        eq(bookmarks.kind, kind),
        eq(bookmarks.archived, false),
      ),
    );

  return rows[0] ?? { total: 0, thisWeek: 0 };
}
