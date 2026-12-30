import { requirePageUser } from "@/features/auth/actions";
import { AccountView } from "@/features/settings/components/account-view";
import { countBookmarksByKind } from "@/server/db/bookmarks";
import { countMemoTotals } from "@/server/db/memos";
import { getPublicSettings } from "@/server/db/user-settings";

export const metadata = { title: "我的" };
export const dynamic = "force-dynamic";

export default async function MePage() {
  const user = await requirePageUser("/me");
  const [settings, kinds, memoTotals] = await Promise.all([
    getPublicSettings(user.id),
    countBookmarksByKind(user.id),
    countMemoTotals(user.id),
  ]);
  const stats = {
    sites: kinds.site,
    skills: kinds.skill,
    prompts: kinds.prompt,
    terms: kinds.term,
    memos: memoTotals.note + memoTotals.inbox + memoTotals.done,
    memosInbox: memoTotals.inbox,
  };
  return (
    <AccountView
      key={user.id}
      userId={user.id}
      email={user.email}
      settings={settings}
      memosInbox={memoTotals.inbox}
      stats={stats}
      isDemo={Boolean(user.isDemo)}
    />
  );
}
