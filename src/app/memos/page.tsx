import { requirePageUser } from "@/features/auth/actions";
import { MemosView } from "@/features/memos/components/memos-view";
import { countMemos, countMemoTotals, listMemoDataset, listMemos, listMemoTags } from "@/server/db/memos";
import { shanghaiDayRange } from "@/server/db/stats";
import { computeMemoTags, computeMemoTotals, filterMemos } from "@/features/memos/filter";
import { MEMO_PAGE_SIZE } from "@/features/memos/schema";
import { getPublicSettings } from "@/server/db/user-settings";
import { parseMemoUrlState, serializeMemoUrlState, toMemoQuery } from "@/features/memos/url-state";
import { listReturnPath } from "@/lib/return-path";

export const metadata = { title: "随记" };
export const dynamic = "force-dynamic";

export default async function MemosPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const initialState = parseMemoUrlState(await searchParams);
  const user = await requirePageUser(listReturnPath("/memos", serializeMemoUrlState(initialState)));
  const initialReady = initialState.view !== "today" && !initialState.date;
  const query = initialReady ? toMemoQuery(initialState) : null;
  const todayRange = shanghaiDayRange();
  const [dataset, settings] = await Promise.all([listMemoDataset(user.id), getPublicSettings(user.id)]);
  if (dataset !== null) {
    const totals = computeMemoTotals(dataset, todayRange);
    const filtered = query ? filterMemos(dataset, query) : [];
    return (
      <MemosView
        key={user.id}
        userId={user.id}
        email={user.email}
        isDemo={Boolean(user.isDemo)}
        settings={settings}
        initialDataset={dataset}
        initialFetchedAt={Date.now()}
        initialItems={filtered.slice(0, MEMO_PAGE_SIZE)}
        initialTotal={filtered.length}
        initialInboxTotal={totals.inbox}
        initialDoneTotal={totals.done}
        initialNoteTotal={totals.note}
        initialTags={computeMemoTags(dataset)}
        initialState={initialState}
        initialReady={initialReady}
        initialToday={{ range: todayRange, total: totals.today }}
      />
    );
  }

  const statusCounts = countMemoTotals(user.id, todayRange);
  const status = query?.status;
  const filteredCount = !query ? Promise.resolve(0) : !query.q && !query.tag
    ? statusCounts.then((counts) => (status ? counts[status] : counts.inbox + counts.done + counts.note))
    : countMemos({ userId: user.id, ...query });
  const [items, counts, tags, filteredTotal] = await Promise.all([
    query ? listMemos({ userId: user.id, ...query, limit: MEMO_PAGE_SIZE }) : Promise.resolve([]),
    statusCounts,
    listMemoTags(user.id),
    filteredCount,
  ]);

  return (
    <MemosView
      key={user.id}
      userId={user.id}
      email={user.email}
      isDemo={Boolean(user.isDemo)}
      settings={settings}
      initialFetchedAt={Date.now()}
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
