import { and, eq, inArray } from "drizzle-orm";
import type { TermMeta } from "@/lib/term-meta";
import { getDb } from "./client";
import { bookmarks, folders } from "./schema";

export type ImportTermDbEntry = {
  externalId: string;
  folderPath: string[];
  title: string;
  summary: string;
  note: string;
  tags: string[];
  meta: TermMeta;
};

type Transaction = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

async function resolveFolders(tx: Transaction, userId: string, entries: ImportTermDbEntry[]) {
  const destinations = new Map<ImportTermDbEntry, string>();
  let foldersCreated = 0;
  const depth = Math.max(0, ...entries.map(entry => entry.folderPath.length));
  if (!depth) return { destinations, foldersCreated };

  const ids = new Map<string, string>();
  const positions = new Map<string | null, number>();
  const key = (parentId: string | null, name: string) => JSON.stringify([parentId, name]);
  async function loadFolders() {
    const rows = await tx.select({
      id: folders.id, name: folders.name, parentId: folders.parentId, position: folders.position,
    }).from(folders).where(and(eq(folders.userId, userId), eq(folders.kind, "term")));
    for (const row of rows) {
      ids.set(key(row.parentId, row.name), row.id);
      positions.set(row.parentId, Math.max(positions.get(row.parentId) ?? 0, row.position + 1));
    }
  }

  await loadFolders();
  for (let level = 0; level < depth; level++) {
    const batch = new Map<string, typeof folders.$inferInsert>();
    const targets = new Map<ImportTermDbEntry, string>();
    for (const entry of entries) {
      const name = entry.folderPath[level];
      if (!name) continue;
      const parentId = destinations.get(entry) ?? null;
      const target = key(parentId, name);
      targets.set(entry, target);
      if (ids.has(target) || batch.has(target)) continue;
      const position = positions.get(parentId) ?? 0;
      positions.set(parentId, position + 1);
      batch.set(target, { userId, kind: "term", name, parentId, position });
    }
    if (batch.size) {
      const rows = await tx.insert(folders).values([...batch.values()]).onConflictDoNothing()
        .returning({ id: folders.id, name: folders.name, parentId: folders.parentId });
      foldersCreated += rows.length;
      for (const row of rows) ids.set(key(row.parentId, row.name), row.id);
      // 并发创建的同名文件夹不会出现在 returning 中。
      if (rows.length < batch.size) await loadFolders();
    }
    for (const [entry, target] of targets) {
      const id = ids.get(target);
      if (!id) throw new Error("无法确定术语所属文件夹");
      destinations.set(entry, id);
    }
  }
  return { destinations, foldersCreated };
}

export async function importTerms(input: {
  userId: string;
  conflictMode: "skip" | "overwrite";
  entries: ImportTermDbEntry[];
}): Promise<{ created: number; updated: number; skipped: number; foldersCreated: number }> {
  const { userId, entries, conflictMode } = input;
  return getDb().transaction(async tx => {
    const unique = new Map<string, ImportTermDbEntry>();
    for (const entry of entries) {
      if (!unique.has(entry.externalId)) unique.set(entry.externalId, entry);
    }
    if (!unique.size) return { created: 0, updated: 0, skipped: 0, foldersCreated: 0 };

    const owner = and(eq(bookmarks.userId, userId), eq(bookmarks.kind, "term"));
    const rows = await tx.select({ id: bookmarks.id, externalId: bookmarks.externalId })
      .from(bookmarks).where(and(owner, inArray(bookmarks.externalId, [...unique.keys()])));
    const existing = new Map(rows.map(row => [row.externalId, row.id]));
    const pending = [...unique.values()].filter(entry =>
      conflictMode === "overwrite" || !existing.has(entry.externalId),
    );
    const { destinations, foldersCreated } = await resolveFolders(tx, userId, pending);
    const inserts: (typeof bookmarks.$inferInsert)[] = [];
    let updated = 0;
    for (const entry of pending) {
      const { externalId, title, summary, note, tags, meta } = entry;
      const fields = { title, summary, note, tags, meta };
      const folderId = destinations.get(entry);
      const id = existing.get(externalId);
      if (id) {
        const changed = await tx.update(bookmarks)
          .set({ ...fields, ...(folderId ? { folderId } : {}), updatedAt: new Date() })
          .where(and(owner, eq(bookmarks.id, id), eq(bookmarks.externalId, externalId)))
          .returning({ id: bookmarks.id });
        updated += changed.length;
      } else {
        inserts.push({
          ...fields, userId, kind: "term", externalId, folderId: folderId ?? null,
          url: `term://${crypto.randomUUID()}`,
        });
      }
    }
    const created = inserts.length
      ? (await tx.insert(bookmarks).values(inserts).onConflictDoNothing().returning({ id: bookmarks.id })).length
      : 0;
    return { created, updated, skipped: entries.length - created - updated, foldersCreated };
  });
}
