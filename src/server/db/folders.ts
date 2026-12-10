import { and, asc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import type { CollectionKind } from "@/lib/kinds";
import { getDb } from "./client";
import { bookmarks, folders } from "./schema";
import { weekStart } from "./stats";

export type Folder = {
  id: string;
  name: string;
  parentId: string | null;
  position: number;
  count: number;
};

export type CollectionOverview = {
  folders: Folder[];
  unfiledCount: number;
  stats: { total: number; thisWeek: number };
};

/** 首屏概览：文件夹树计数、未分类数与统计共用一次按 folder_id 分组的计数，与文件夹查询并行。 */
export async function getCollectionOverview(
  userId: string,
  kind: CollectionKind,
): Promise<CollectionOverview> {
  const db = getDb();
  const [rows, directRows] = await Promise.all([
    db
      .select({
        id: folders.id,
        name: folders.name,
        parentId: folders.parentId,
        position: folders.position,
      })
      .from(folders)
      .where(and(eq(folders.userId, userId), eq(folders.kind, kind)))
      .orderBy(asc(folders.position), asc(folders.name)),
    db
      .select({
        folderId: bookmarks.folderId,
        value: sql<number>`count(*)::int`,
        thisWeek: sql<number>`count(*) filter (where ${bookmarks.createdAt} >= ${weekStart().toISOString()})::int`,
      })
      .from(bookmarks)
      .where(
        and(
          eq(bookmarks.userId, userId),
          eq(bookmarks.kind, kind),
        ),
      )
      .groupBy(bookmarks.folderId),
  ]);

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

  let unfiledCount = 0;
  let all = 0;
  let thisWeek = 0;
  for (const row of directRows) {
    all += row.value;
    thisWeek += row.thisWeek;
    if (row.folderId === null) unfiledCount = row.value;
  }

  return {
    folders: rows.map((row) => ({ ...row, count: total(row.id) })),
    unfiledCount,
    stats: { total: all, thisWeek },
  };
}

export async function listFolders(userId: string, kind: CollectionKind): Promise<Folder[]> {
  return (await getCollectionOverview(userId, kind)).folders;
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
