"use client";

import { useRouter } from "next/navigation";
import { broadcastChange } from "@/lib/cache-sync";
import { Brand } from "@/components/brand";
import { SessionBoundary } from "@/features/auth/components/session-boundary";
import type { Folder } from "@/server/db/bookmarks";
import { BookmarkDialog } from "./bookmark-dialog";

export function QuickSave({
  userId,
  url,
  title,
  reenter,
  folders,
  tagSuggestions,
}: {
  userId: string;
  url: string;
  title: string;
  reenter?: boolean;
  folders: Folder[];
  tagSuggestions: string[];
}) {
  const router = useRouter();

  return (
    <SessionBoundary userId={userId}>
    <main className="app-bg flex min-h-screen items-center justify-center px-5">
      <div className="text-center">
        <Brand href="/sites" subtitle="PRIVATE LIBRARY" />
        <p className="mt-4 text-[13px] text-muted">正在打开保存窗口…</p>
      </div>

      <BookmarkDialog
        userId={userId}
        kind="site"
        folders={folders}
        tagSuggestions={tagSuggestions}
        editing={null}
        initial={{ url, title, reenter }}
        onSaved={() => broadcastChange(userId, "site")}
        onFolderChanged={() => broadcastChange(userId, "site")}
        redirectOnSave="/sites"
        onClose={() => router.push("/sites")}
      />
    </main>
    </SessionBoundary>
  );
}
