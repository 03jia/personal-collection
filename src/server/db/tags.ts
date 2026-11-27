import { and, eq, sql } from "drizzle-orm";
import type { CollectionKind } from "@/lib/kinds";
import { getDb } from "./client";
import { bookmarks } from "./schema";

export async function listTags(
  userId: string,
  kind: CollectionKind,
): Promise<{ name: string; count: number }[]> {
  const rows = await getDb()
    .select({ name: sql<string>`tag`, count: sql<number>`count(*)::int` })
    .from(
      sql`(select unnest(${bookmarks.tags}) as tag from ${bookmarks} where ${bookmarks.userId} = ${userId} and ${bookmarks.kind} = ${kind}) tags`,
    )
    .groupBy(sql`tag`)
    .orderBy(sql`tag`);
  return rows;
}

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
