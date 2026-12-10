import { requirePageUser } from "@/features/auth/actions";
import { MemosView } from "@/features/memos/components/memos-view";
import { countMemos, countMemoTotals, listMemos, listMemoTags } from "@/server/db/memos";
import { shanghaiDayRange } from "@/server/db/stats";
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
  const todayRange = shanghaiDayRange();
  const statusCounts = countMemoTotals(user.id, todayRange);
  const status = query?.status;
  const filteredCount = !query ? Promise.resolve(0) : !query.q && !query.tag
    ? statusCounts.then((counts) => (status ? counts[status] : counts.inbox + counts.done + counts.note))
    : countMemos({ userId: user.id, ...query });
  const [items, counts, tags, settings, filteredTotal] = await Promise.all([
    query ? listMemos({ userId: user.id, ...query, limit: MEMO_PAGE_SIZE }) : Promise.resolve([]),
    statusCounts,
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
      initialInboxTotal={counts.inbox}
      initialDoneTotal={counts.done}
      initialNoteTotal={counts.note}
      initialTags={tags}
      initialState={initialState}
      initialTotal={filteredTotal}
      initialReady={initialReady}
      initialToday={{ range: todayRange, total: counts.today }}
    />
  );
}
