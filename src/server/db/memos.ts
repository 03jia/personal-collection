import { and, asc, desc, eq, or, sql, type SQL } from "drizzle-orm";
import { getDb } from "./client";
import { memos } from "./schema";

export type MemoStatus = "inbox" | "done";

export type Memo = {
  id: string;
  userId: string;
  body: string;
  sourceUrl: string | null;
  tags: string[];
  status: MemoStatus;
  doneAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type MemoTag = { name: string; count: number };

function toMemo(row: typeof memos.$inferSelect): Memo {
  return {
    ...row,
    status: row.status as MemoStatus,
    doneAt: row.doneAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export type ListMemosInput = {
  userId: string;
  status: MemoStatus;
  q?: string;
  tag?: string;
  limit?: number;
  offset?: number;
};

function listConditions(input: Omit<ListMemosInput, "limit" | "offset">): SQL[] {
  const conditions: SQL[] = [
    eq(memos.userId, input.userId),
    eq(memos.status, input.status),
  ];
  if (input.tag) conditions.push(sql`${input.tag} = any(${memos.tags})`);
  const keyword = input.q?.trim();
  if (keyword) {
    const term = `%${keyword}%`;
    const search = or(sql`${memos.body} ilike ${term}`, sql`${memos.sourceUrl} ilike ${term}`);
    if (search) conditions.push(search);
  }
  return conditions;
}

function orderBy(status: MemoStatus): SQL[] {
  return status === "done"
    ? [desc(memos.doneAt), desc(memos.id)]
    : [desc(memos.createdAt), desc(memos.id)];
}

export async function listMemos(input: ListMemosInput): Promise<Memo[]> {
  const query = getDb()
    .select()
    .from(memos)
    .where(and(...listConditions(input)))
    .orderBy(...orderBy(input.status));

  const rows = input.limit
    ? await query.limit(input.limit).offset(input.offset ?? 0)
    : await query;
  return rows.map(toMemo);
}

export async function countMemos(
  input: Omit<ListMemosInput, "limit" | "offset">,
): Promise<number> {
  const rows = await getDb()
    .select({ value: sql<number>`count(*)::int` })
    .from(memos)
    .where(and(...listConditions(input)));
  return rows[0]?.value ?? 0;
}

export async function exportMemos(userId: string): Promise<Memo[]> {
  const rows = await getDb()
    .select()
    .from(memos)
    .where(eq(memos.userId, userId))
    .orderBy(desc(memos.createdAt), desc(memos.id));
  return rows.map(toMemo);
}

export async function listMemoTags(userId: string): Promise<MemoTag[]> {
  return getDb()
    .select({ name: sql<string>`tag`, count: sql<number>`count(*)::int` })
    .from(
      sql`(select unnest(${memos.tags}) as tag from ${memos} where ${memos.userId} = ${userId}) memo_tags`,
    )
    .groupBy(sql`tag`)
    .orderBy(desc(sql`count(*)`), asc(sql`tag`));
}

export async function createMemo(input: {
  userId: string;
  body: string;
  sourceUrl: string | null;
  tags: string[];
}): Promise<Memo> {
  const rows = await getDb().insert(memos).values(input).returning();
  return toMemo(rows[0]);
}

export async function updateMemo(
  userId: string,
  id: string,
  input: { body: string; sourceUrl: string | null; tags: string[] },
): Promise<Memo | null> {
  const rows = await getDb()
    .update(memos)
    .set({ ...input, updatedAt: new Date() })
    .where(and(eq(memos.id, id), eq(memos.userId, userId)))
    .returning();
  return rows[0] ? toMemo(rows[0]) : null;
}

export async function setMemoStatus(
  userId: string,
  id: string,
  status: MemoStatus,
): Promise<Memo | null> {
  const rows = await getDb()
    .update(memos)
    .set({
      status,
      doneAt: status === "done" ? new Date() : null,
      updatedAt: new Date(),
    })
    .where(and(eq(memos.id, id), eq(memos.userId, userId)))
    .returning();
  return rows[0] ? toMemo(rows[0]) : null;
}

export async function deleteMemo(userId: string, id: string): Promise<boolean> {
  const rows = await getDb()
    .delete(memos)
    .where(and(eq(memos.id, id), eq(memos.userId, userId)))
    .returning({ id: memos.id });
  return rows.length > 0;
}
