import { and, asc, desc, eq, gte, inArray, isNull, lt, or, sql, type SQL } from "drizzle-orm";
import { MEMO_MEMORY_LIMIT } from "@/features/memos/schema";
import { getDb, type Db } from "./client";
import { boundedDataset } from "./dataset";
import { memos } from "./schema";

export type MemoStatus = "note" | "inbox" | "done";

export type Memo = {
  id: string;
  userId: string;
  title: string | null;
  body: string;
  sourceUrl: string | null;
  tags: string[];
  status: MemoStatus;
  doneAt: string | null;
  pinnedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type MemoTagType = "note" | "todo";
export type MemoTag = { type: MemoTagType; name: string; count: number };
export type MemoDayCount = { date: string; inbox: number; total: number };

function toMemo(row: typeof memos.$inferSelect): Memo {
  return {
    ...row,
    status: row.status as MemoStatus,
    doneAt: row.doneAt?.toISOString() ?? null,
    pinnedAt: row.pinnedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export type ListMemosInput = {
  userId: string;
  status?: MemoStatus;
  createdFrom?: string;
  createdBefore?: string;
  q?: string;
  tag?: string;
  tagType?: MemoTagType;
  limit?: number;
  offset?: number;
};

function listConditions(input: Omit<ListMemosInput, "limit" | "offset">): SQL[] {
  const conditions: SQL[] = [
    eq(memos.userId, input.userId),
  ];
  if (input.status) conditions.push(eq(memos.status, input.status));
  else if (input.tag && input.tagType) conditions.push(memoTagCondition(input.tagType));
  if (input.createdFrom) conditions.push(gte(memos.createdAt, new Date(input.createdFrom)));
  if (input.createdBefore) conditions.push(lt(memos.createdAt, new Date(input.createdBefore)));
  if (input.tag) conditions.push(sql`${input.tag} = any(${memos.tags})`);
  const keyword = input.q?.trim();
  if (keyword) {
    const term = `%${keyword}%`;
    const search = or(
      sql`${memos.title} ilike ${term}`,
      sql`${memos.body} ilike ${term}`,
      sql`${memos.sourceUrl} ilike ${term}`,
    );
    if (search) conditions.push(search);
  }
  return conditions;
}

export async function listMemos(input: ListMemosInput): Promise<Memo[]> {
  const query = getDb()
    .select()
    .from(memos)
    .where(and(...listConditions(input)))
    .orderBy(sql`${memos.pinnedAt} desc nulls last`, desc(memos.createdAt), desc(memos.id));

  const rows = input.limit
    ? await query.limit(input.limit).offset(input.offset ?? 0)
    : await query;
  return rows.map(toMemo);
}

export async function listMemoDataset(userId: string, limit = MEMO_MEMORY_LIMIT): Promise<Memo[] | null> {
  const rows = await getDb().select().from(memos)
    .where(eq(memos.userId, userId))
    .orderBy(sql`${memos.pinnedAt} desc nulls last`, desc(memos.createdAt), desc(memos.id))
    .limit(limit + 1);
  return boundedDataset(rows, limit)?.map(toMemo) ?? null;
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

/**
 * 一次查询返回三种状态各自的总数和 today 区间内的记录数，
 * 等价于分别调用不带筛选的 countMemos({ status }) 与 countMemos({ createdFrom, createdBefore })。
 */
export async function countMemoTotals(
  userId: string,
  today?: { createdFrom: string; createdBefore: string },
): Promise<Record<MemoStatus | "today", number>> {
  const rows = await getDb()
    .select({
      note: sql<number>`(count(*) filter (where ${memos.status} = 'note'))::int`,
      inbox: sql<number>`(count(*) filter (where ${memos.status} = 'inbox'))::int`,
      done: sql<number>`(count(*) filter (where ${memos.status} = 'done'))::int`,
      today: today
        ? sql<number>`(count(*) filter (where ${memos.createdAt} >= ${today.createdFrom} and ${memos.createdAt} < ${today.createdBefore}))::int`
        : sql<number>`0::int`,
    })
    .from(memos)
    .where(eq(memos.userId, userId));
  return rows[0] ?? { note: 0, inbox: 0, done: 0, today: 0 };
}

export async function listMemoDays(input: { userId: string; timeZone: string; createdFrom: string; createdBefore: string }): Promise<MemoDayCount[]> {
  const date = sql<string>`to_char(${memos.createdAt} at time zone ${input.timeZone}, 'YYYY-MM-DD')`;
  return getDb()
    .select({
      date,
      inbox: sql<number>`(count(*) filter (where ${memos.status} = 'inbox'))::int`,
      total: sql<number>`count(*)::int`,
    })
    .from(memos)
    .where(and(...listConditions({ userId: input.userId, createdFrom: input.createdFrom, createdBefore: input.createdBefore })))
    .groupBy(sql`1`)
    .orderBy(sql`1`);
}

export async function getFirstMemoCreatedAt(userId: string): Promise<string | null> {
  const rows = await getDb()
    .select({ createdAt: memos.createdAt })
    .from(memos)
    .where(eq(memos.userId, userId))
    .orderBy(asc(memos.createdAt))
    .limit(1);
  return rows[0]?.createdAt.toISOString() ?? null;
}

export async function exportMemos(userId: string, db: Pick<Db, "select"> = getDb()): Promise<Memo[]> {
  const rows = await db
    .select()
    .from(memos)
    .where(eq(memos.userId, userId))
    .orderBy(desc(memos.createdAt), desc(memos.id));
  return rows.map(toMemo);
}

export async function listMemoTags(userId: string): Promise<MemoTag[]> {
  return getDb()
    .select({ type: sql<MemoTagType>`type`, name: sql<string>`tag`, count: sql<number>`count(*)::int` })
    .from(
      sql`(select case when ${memos.status} = 'note' then 'note' else 'todo' end as type,
        unnest(${memos.tags}) as tag from ${memos} where ${memos.userId} = ${userId}) memo_tags`,
    )
    .groupBy(sql`type`, sql`tag`)
    .orderBy(desc(sql`count(*)`), asc(sql`tag`));
}

function memoTagCondition(type: MemoTagType): SQL {
  return type === "note" ? eq(memos.status, "note") : inArray(memos.status, ["inbox", "done"]);
}

export async function renameMemoTag(userId: string, type: MemoTagType, from: string, to: string): Promise<number> {
  const rows = await getDb().update(memos).set({
    tags: sql`(select coalesce(array_agg(tag order by ord), '{}') from (
      select tag, min(ord) as ord
      from unnest(array_replace(${memos.tags}, ${from}, ${to})) with ordinality as u(tag, ord)
      group by tag
    ) normalized)`,
    updatedAt: new Date(),
  }).where(and(eq(memos.userId, userId), memoTagCondition(type), sql`${from} = any(${memos.tags})`))
    .returning({ id: memos.id });
  return rows.length;
}

export async function createMemo(input: {
  userId: string;
  title?: string | null;
  body: string;
  sourceUrl: string | null;
  tags: string[];
  status: "note" | "inbox";
}): Promise<Memo> {
  const rows = await getDb().insert(memos).values({ ...input, title: input.title ?? null }).returning();
  return toMemo(rows[0]);
}

export async function syncMemo(input: {
  id: string;
  userId: string;
  title?: string | null;
  body: string;
  sourceUrl: string | null;
  tags: string[];
  status: "note" | "inbox";
  createdAt: Date;
}): Promise<Memo | null> {
  const db = getDb();
  const inserted = await db.insert(memos).values({ ...input, title: input.title ?? null })
    .onConflictDoNothing({ target: memos.id }).returning();
  if (inserted[0]) return toMemo(inserted[0]);
  // A lost response must not create a duplicate or overwrite later cloud edits.
  const existing = await db.select().from(memos)
    .where(and(eq(memos.id, input.id), eq(memos.userId, input.userId))).limit(1);
  return existing[0] ? toMemo(existing[0]) : null;
}

type MemoContent = Pick<Memo, "body" | "sourceUrl" | "tags"> & { title?: string | null };

function matchesContent(content: MemoContent) {
  return and(
    content.title == null ? isNull(memos.title) : eq(memos.title, content.title),
    eq(memos.body, content.body),
    content.sourceUrl === null ? isNull(memos.sourceUrl) : eq(memos.sourceUrl, content.sourceUrl),
    eq(memos.tags, content.tags),
  );
}

export async function updateMemo(
  userId: string,
  id: string,
  input: MemoContent & { original?: MemoContent },
): Promise<Memo | null> {
  const rows = await getDb()
    .update(memos)
    .set({
      title: input.title ?? null,
      body: input.body,
      sourceUrl: input.sourceUrl,
      tags: input.tags,
      updatedAt: new Date(),
    })
    .where(and(
      eq(memos.id, id),
      eq(memos.userId, userId),
      // An identical retry after a lost acknowledgement is safe. Pin and status changes are independent.
      input.original && or(matchesContent(input.original), matchesContent(input)),
    ))
    .returning();
  return rows[0] ? toMemo(rows[0]) : null;
}

export async function setMemoStatus(
  userId: string,
  id: string,
  status: "inbox" | "done",
): Promise<Memo | null> {
  const rows = await getDb()
    .update(memos)
    .set({
      status,
      doneAt: status === "done" ? new Date() : null,
      updatedAt: new Date(),
    })
    .where(and(eq(memos.id, id), eq(memos.userId, userId), inArray(memos.status, ["inbox", "done"])))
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

export async function setMemoPinned(userId: string, id: string, pinned: boolean): Promise<Memo | null> {
  const rows = await getDb()
    .update(memos)
    .set({
      pinnedAt: pinned ? sql`coalesce(${memos.pinnedAt}, now())` : null,
      updatedAt: new Date(),
    })
    .where(and(eq(memos.id, id), eq(memos.userId, userId), eq(memos.status, "note")))
    .returning();
  return rows[0] ? toMemo(rows[0]) : null;
}
