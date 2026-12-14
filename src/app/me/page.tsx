import { requirePageUser } from "@/features/auth/actions";
import { AccountView } from "@/features/settings/components/account-view";
import { countMemos } from "@/server/db/memos";
import { getPublicSettings } from "@/server/db/user-settings";

export const metadata = { title: "我的" };
export const dynamic = "force-dynamic";

export default async function MePage() {
  const user = await requirePageUser("/me");
  const [settings, memosInbox] = await Promise.all([
    getPublicSettings(user.id),
    countMemos({ userId: user.id, status: "inbox" }),
  ]);
  return <AccountView userId={user.id} email={user.email} settings={settings} memosInbox={memosInbox} />;
}
