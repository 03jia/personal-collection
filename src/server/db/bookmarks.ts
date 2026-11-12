import { and, asc, desc, eq, inArray, isNull, ne, or, sql, type SQL } from "drizzle-orm";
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

export type SortKey = "recent" | "oldest" | "title" | "updated" | "installs";

export type ListInput = {
  userId: string;
  kind: CollectionKind;
  archived: boolean;
  folderIds?: string[] | null;
  unfiled?: boolean;
  tag?: string | null;
  q?: string | null;
  sort?: SortKey;
  partialOnly?: boolean;
  limit?: number;
  offset?: number;
};

const toBookmark = (row: typeof bookmarks.$inferSelect): Bookmark => ({
  ...row,
  kind: row.kind as CollectionKind,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

function listConditions(input: Omit<ListInput, "limit" | "offset">): SQL[] {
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

  if (input.partialOnly) {
    conditions.push(sql`(${bookmarks.meta}->>'partial') is distinct from 'false'`);
  }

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

export async function listBookmarks(input: ListInput): Promise<Bookmark[]> {
  const base = getDb()
    .select()
    .from(bookmarks)
    .where(and(...listConditions(input)))
    .orderBy(...orderBy(input.sort));

  const rows = input.limit
    ? await base.limit(input.limit).offset(input.offset ?? 0)
    : await base;

  return rows.map(toBookmark);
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
        eq(bookmarks.archived, false),
        sql`(${bookmarks.meta}->>'partial') is distinct from 'false'`,
      ),
    );
  return rows[0]?.value ?? 0;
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

const normalizedTagsSql = sql`(
  select coalesce(array_agg(tag order by ord), '{}')
  from (
    select btrim(tag) as tag, min(ord) as ord
    from unnest(${bookmarks.tags}) with ordinality as u(tag, ord)
    where btrim(tag) <> ''
    group by btrim(tag)
    order by ord
    limit 8
  ) normalized
)`;

export async function renameTag(
  userId: string,
  kind: CollectionKind,
  from: string,
  to: string,
): Promise<number> {
  const rows = await getDb()
    .update(bookmarks)
    .set({
      tags: sql`(
        select coalesce(array_agg(tag order by ord), '{}')
        from (
          select btrim(tag) as tag, min(ord) as ord
          from unnest(array_replace(${bookmarks.tags}, ${from}, ${to})) with ordinality as u(tag, ord)
          where btrim(tag) <> ''
          group by btrim(tag)
          order by ord
          limit 8
        ) normalized
      )`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(bookmarks.userId, userId),
        eq(bookmarks.kind, kind),
        sql`${from} = any(${bookmarks.tags})`,
      ),
    )
    .returning({ id: bookmarks.id });
  return rows.length;
}

export async function deleteTag(
  userId: string,
  kind: CollectionKind,
  name: string,
): Promise<number> {
  const rows = await getDb()
    .update(bookmarks)
    .set({
      tags: sql`array_remove(${bookmarks.tags}, ${name})`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(bookmarks.userId, userId),
        eq(bookmarks.kind, kind),
        sql`${name} = any(${bookmarks.tags})`,
      ),
    )
    .returning({ id: bookmarks.id });
  return rows.length;
}

export async function cleanupTags(
  userId: string,
  kind: CollectionKind,
): Promise<number> {
  const rows = await getDb()
    .update(bookmarks)
    .set({ tags: normalizedTagsSql, updatedAt: new Date() })
    .where(
      and(
        eq(bookmarks.userId, userId),
        eq(bookmarks.kind, kind),
        sql`${bookmarks.tags} is distinct from ${normalizedTagsSql}`,
      ),
    )
    .returning({ id: bookmarks.id });
  return rows.length;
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
    kind?: CollectionKind;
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
  const { kind, ...changes } = input;
  const rows = await getDb()
    .update(bookmarks)
    .set({ ...changes, updatedAt: new Date() })
    .where(
      and(
        eq(bookmarks.id, id),
        eq(bookmarks.userId, userId),
        kind ? eq(bookmarks.kind, kind) : undefined,
      ),
    )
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

async function assertFolderNameAvailable(
  db: ReturnType<typeof getDb>,
  userId: string,
  kind: CollectionKind,
  name: string,
  parentId: string | null,
  excludeId?: string,
): Promise<void> {
  const rows = await db
    .select({ id: folders.id })
    .from(folders)
    .where(
      and(
        eq(folders.userId, userId),
        eq(folders.kind, kind),
        eq(folders.name, name),
        parentId ? eq(folders.parentId, parentId) : isNull(folders.parentId),
        excludeId ? ne(folders.id, excludeId) : undefined,
      ),
    )
    .limit(1);
  if (rows[0]) throw new Error("FOLDER_NAME_TAKEN");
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

  await assertFolderNameAvailable(db, userId, kind, name, parentId);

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

export async function importBookmarks(input: {
  userId: string;
  kind: CollectionKind;
  entries: {
    folderPath: string[];
    title: string;
    url: string;
    summary?: string | null;
    siteName?: string | null;
    faviconUrl?: string | null;
    coverUrl?: string | null;
  }[];
}): Promise<{ created: number; skipped: number; foldersCreated: number }> {
  const db = getDb();

  return db.transaction(async (tx) => {
    const seen = new Set<string>();
    const unique: typeof input.entries = [];
    let skipped = 0;
    for (const entry of input.entries) {
      if (seen.has(entry.url)) {
        skipped += 1;
        continue;
      }
      seen.add(entry.url);
      unique.push(entry);
    }

    const existingUrls =
      unique.length === 0
        ? new Set<string>()
        : new Set(
            (
              await tx
                .select({ url: bookmarks.url })
                .from(bookmarks)
                .where(
                  and(
                    eq(bookmarks.userId, input.userId),
                    eq(bookmarks.kind, input.kind),
                    inArray(
                      bookmarks.url,
                      unique.map((entry) => entry.url),
                    ),
                  ),
                )
            ).map((row) => row.url),
          );
    const pending = unique.filter((entry) => !existingUrls.has(entry.url));
    skipped += unique.length - pending.length;

    if (pending.length === 0) return { created: 0, skipped, foldersCreated: 0 };

    const existingFolders = await tx
      .select({
        id: folders.id,
        name: folders.name,
        parentId: folders.parentId,
        position: folders.position,
      })
      .from(folders)
      .where(and(eq(folders.userId, input.userId), eq(folders.kind, input.kind)));

    const folderIds = new Map<string, string>();
    const nextPosition = new Map<string, number>();
    for (const folder of existingFolders) {
      const parentKey = folder.parentId ?? "root";
      const key = `${parentKey}\u0000${folder.name}`;
      if (!folderIds.has(key)) folderIds.set(key, folder.id);
      nextPosition.set(parentKey, Math.max(nextPosition.get(parentKey) ?? 0, folder.position + 1));
    }

    const paths = new Map<string, string[]>();
    for (const entry of pending) {
      for (let index = 1; index <= entry.folderPath.length; index += 1) {
        const path = entry.folderPath.slice(0, index);
        paths.set(JSON.stringify(path), path);
      }
    }

    let foldersCreated = 0;
    const folderIdByPath = new Map<string, string>();

    const pathsByDepth = new Map<number, string[][]>();
    for (const path of paths.values()) {
      const list = pathsByDepth.get(path.length) ?? [];
      list.push(path);
      pathsByDepth.set(path.length, list);
    }

    for (const depth of [...pathsByDepth.keys()].sort((a, b) => a - b)) {
      const batch: (typeof folders.$inferInsert)[] = [];
      const batchPaths: string[][] = [];

      for (const path of pathsByDepth.get(depth) ?? []) {
        const parentPath = path.slice(0, -1);
        const parentId =
          parentPath.length > 0 ? folderIdByPath.get(JSON.stringify(parentPath)) ?? null : null;
        if (parentPath.length > 0 && !parentId) continue;

        const existingId = folderIds.get(`${parentId ?? "root"}\u0000${path[path.length - 1]}`);
        if (existingId) {
          folderIdByPath.set(JSON.stringify(path), existingId);
          continue;
        }

        const parentKey = parentId ?? "root";
        const position = nextPosition.get(parentKey) ?? 0;
        nextPosition.set(parentKey, position + 1);
        batch.push({
          userId: input.userId,
          kind: input.kind,
          name: path[path.length - 1],
          parentId,
          position,
        });
        batchPaths.push(path);
      }
      if (batch.length === 0) continue;

      const inserted = await tx
        .insert(folders)
        .values(batch)
        .onConflictDoNothing({
          target: [folders.userId, folders.kind, folders.parentId, folders.name],
        })
        .returning({ id: folders.id, name: folders.name, parentId: folders.parentId });
      foldersCreated += inserted.length;
      for (const row of inserted) {
        folderIds.set(`${row.parentId ?? "root"}\u0000${row.name}`, row.id);
      }

      for (const path of batchPaths) {
        const parentPath = path.slice(0, -1);
        const parentId =
          parentPath.length > 0 ? folderIdByPath.get(JSON.stringify(parentPath)) ?? null : null;
        const folderId = folderIds.get(`${parentId ?? "root"}\u0000${path[path.length - 1]}`);
        if (folderId) folderIdByPath.set(JSON.stringify(path), folderId);
      }

      // 并发导入时 onConflictDoNothing 可能不返回已存在的文件夹，回查后继续映射下一层。
      const unresolved = batchPaths.filter((path) => !folderIdByPath.has(JSON.stringify(path)));
      if (unresolved.length === 0) continue;

      const currentFolders = await tx
        .select({ id: folders.id, name: folders.name, parentId: folders.parentId })
        .from(folders)
        .where(and(eq(folders.userId, input.userId), eq(folders.kind, input.kind)));
      for (const folder of currentFolders) {
        folderIds.set(`${folder.parentId ?? "root"}\u0000${folder.name}`, folder.id);
      }
      for (const path of unresolved) {
        const parentPath = path.slice(0, -1);
        const parentId =
          parentPath.length > 0 ? folderIdByPath.get(JSON.stringify(parentPath)) ?? null : null;
        const folderId = folderIds.get(`${parentId ?? "root"}\u0000${path[path.length - 1]}`);
        if (folderId) folderIdByPath.set(JSON.stringify(path), folderId);
      }
    }

    const values: (typeof bookmarks.$inferInsert)[] = [];
    for (const entry of pending) {
      const folderId =
        entry.folderPath.length > 0
          ? folderIdByPath.get(JSON.stringify(entry.folderPath)) ?? null
          : null;

      values.push({
        userId: input.userId,
        kind: input.kind,
        externalId: null,
        folderId,
        url: entry.url,
        title: entry.title,
        summary: entry.summary ?? null,
        note: null,
        tags: [],
        siteName: entry.siteName ?? null,
        faviconUrl: entry.faviconUrl ?? null,
        coverUrl: entry.coverUrl ?? null,
        meta: {},
        archived: false,
      });
    }

    let created = 0;
    for (let index = 0; index < values.length; index += 200) {
      const rows = await tx
        .insert(bookmarks)
        .values(values.slice(index, index + 200))
        .onConflictDoNothing({
          target: [bookmarks.userId, bookmarks.kind, bookmarks.url],
        })
        .returning({ id: bookmarks.id });
      created += rows.length;
    }

    skipped += values.length - created;
    return { created, skipped, foldersCreated };
  });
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
  const db = getDb();
  const rows = await db
    .select({ kind: folders.kind, parentId: folders.parentId })
    .from(folders)
    .where(and(eq(folders.id, id), eq(folders.userId, userId)))
    .limit(1);
  const folder = rows[0];
  if (!folder) return;

  await assertFolderNameAvailable(
    db,
    userId,
    folder.kind as CollectionKind,
    name,
    folder.parentId,
    id,
  );

  await db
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
