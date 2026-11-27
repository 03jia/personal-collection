import { and, eq, sql } from "drizzle-orm";
import type { CollectionKind } from "@/lib/kinds";
import { getDb } from "./client";
import { bookmarks } from "./schema";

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
      ),
    );

  return rows[0] ?? { total: 0, thisWeek: 0 };
}
