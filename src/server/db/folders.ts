import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { CollectionKind } from "@/lib/kinds";
import { getDb } from "./client";
import { bookmarks, folders } from "./schema";
import { weekStart } from "./stats";
import { withFolderCounts } from "@/lib/folder-counts";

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

  const direct = new Map(directRows.map((row) => [row.folderId, row.value]));

  let unfiledCount = 0;
  let all = 0;
  let thisWeek = 0;
  for (const row of directRows) {
    all += row.value;
    thisWeek += row.thisWeek;
    if (row.folderId === null) unfiledCount = row.value;
  }

  return {
    folders: withFolderCounts(rows, direct),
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

export async function renameFolder(userId: string, kind: CollectionKind, id: string, originalName: string, name: string) {
  // 两个同级唯一索引负责重名检查，原名或同一目标名可提交（含断网后的重试）。
  const changed = await getDb().update(folders)
    .set({ name })
    .where(and(
      eq(folders.id, id), eq(folders.userId, userId), eq(folders.kind, kind),
      inArray(folders.name, [originalName, name]),
    ))
    .returning({ id: folders.id });
  return changed.length > 0;
}

export async function deleteFolder(userId: string, kind: CollectionKind, id: string, originalName: string) {
  // 匹配确认框中的目录。已有外键级联删除子目录，保留并取消归类其中的收藏。
  const removed = await getDb().delete(folders)
    .where(and(
      eq(folders.id, id), eq(folders.userId, userId), eq(folders.kind, kind), eq(folders.name, originalName),
    ))
    .returning({ id: folders.id });
  return removed.length > 0;
}
