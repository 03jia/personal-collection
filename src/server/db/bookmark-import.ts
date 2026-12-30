import { and, eq, inArray } from "drizzle-orm";
import type { CollectionKind } from "@/lib/kinds";
import { getDb } from "./client";
import { bookmarks, folders } from "./schema";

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
        // 根目录和子目录的同名约束来自两个不同的唯一索引，冲突后统一回查。
        .onConflictDoNothing()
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

      if (entry.folderPath.length && !folderId) throw new Error("IMPORT_FOLDER_CHANGED");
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
