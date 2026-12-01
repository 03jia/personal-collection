import { requirePageUser } from "@/features/auth/actions";
import { MemosView } from "@/features/memos/components/memos-view";
import { countMemos, listMemos, listMemoTags } from "@/server/db/memos";
import { MEMO_PAGE_SIZE } from "@/features/memos/schema";
import { getPublicSettings } from "@/server/db/user-settings";
import { parseMemoUrlState, toMemoQuery } from "@/features/memos/url-state";

export const metadata = { title: "随记" };
export const dynamic = "force-dynamic";

export default async function MemosPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePageUser("/memos");
  const initialState = parseMemoUrlState(await searchParams);
  const initialReady = initialState.view !== "today" && !initialState.date;
  const query = initialReady ? toMemoQuery(initialState) : null;
  const inboxCount = countMemos({ userId: user.id, status: "inbox" });
  const doneCount = countMemos({ userId: user.id, status: "done" });
  const noteCount = countMemos({ userId: user.id, status: "note" });
  const filteredCount = !query ? Promise.resolve(0) : !query.q && !query.tag
    ? (query.status ? { inbox: inboxCount, done: doneCount, note: noteCount }[query.status]
      : Promise.all([inboxCount, doneCount, noteCount]).then((counts) => counts.reduce((sum, count) => sum + count, 0)))
    : countMemos({ userId: user.id, ...query });
  const [items, inboxTotal, doneTotal, noteTotal, tags, settings, filteredTotal] = await Promise.all([
    query ? listMemos({ userId: user.id, ...query, limit: MEMO_PAGE_SIZE }) : Promise.resolve([]),
    inboxCount,
    doneCount,
    noteCount,
    listMemoTags(user.id),
    getPublicSettings(user.id),
    filteredCount,
  ]);

  return (
    <MemosView
      key={user.id}
      userId={user.id}
      email={user.email}
      settings={settings}
      initialItems={items}
      initialInboxTotal={inboxTotal}
      initialDoneTotal={doneTotal}
      initialNoteTotal={noteTotal}
      initialTags={tags}
      initialState={initialState}
      initialTotal={filteredTotal}
      initialReady={initialReady}
    />
  );
}
