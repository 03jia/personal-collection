import { requirePageUser } from "@/features/auth/actions";
import { MemosView } from "@/features/memos/components/memos-view";
import { countMemos, listMemos, listMemoTags } from "@/server/db/memos";
import { MEMO_PAGE_SIZE } from "@/features/memos/schema";

export const metadata = { title: "随记" };
export const dynamic = "force-dynamic";

export default async function MemosPage() {
  const user = await requirePageUser("/memos");
  const [items, inboxTotal, doneTotal, tags] = await Promise.all([
    listMemos({ userId: user.id, status: "inbox", limit: MEMO_PAGE_SIZE }),
    countMemos({ userId: user.id, status: "inbox" }),
    countMemos({ userId: user.id, status: "done" }),
    listMemoTags(user.id),
  ]);

  return (
    <MemosView
      initialItems={items}
      initialInboxTotal={inboxTotal}
      initialDoneTotal={doneTotal}
      initialTags={tags}
    />
  );
}
