"use client";

import { LogoutIcon } from "@/components/icons";
import { logoutAction } from "@/features/auth/actions";
import { clearCollectionCache } from "./collection-cache";
import { clearMemoCache } from "@/features/memos/components/memo-cache";
import { clearMemoDrafts } from "@/features/memos/draft-storage";
import { countLocalMemos } from "@/features/memos/local-outbox";
import { Confirm } from "@/components/confirm";
import { cn } from "@/lib/utils";
import { useRef, useState, type FormEvent } from "react";

export function LogoutButton({
  userId,
  collapsed = false,
  variant = "icon",
  className,
  skipLocalCheck = false,
}: {
  userId: string;
  collapsed?: boolean;
  variant?: "icon" | "text";
  className?: string;
  skipLocalCheck?: boolean;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const allowedRef = useRef(false);
  const checkingRef = useRef(false);
  const [confirmation, setConfirmation] = useState<"pending" | "unavailable" | null>(null);
  function proceed() {
    allowedRef.current = true;
    setConfirmation(null);
    formRef.current?.requestSubmit();
  }
  async function check(event: FormEvent<HTMLFormElement>) {
    if (skipLocalCheck || allowedRef.current) {
      allowedRef.current = false;
      clearCollectionCache();
      clearMemoCache();
      clearMemoDrafts(userId);
      return;
    }
    event.preventDefault();
    if (checkingRef.current) return;
    checkingRef.current = true;
    try {
      if (await countLocalMemos(userId)) setConfirmation("pending");
      else proceed();
    } catch { setConfirmation("unavailable"); }
    finally { checkingRef.current = false; }
  }
  return (
    <>
    <form
      ref={formRef}
      action={logoutAction.bind(null, userId)}
      onSubmit={(event) => void check(event)}
    >
      <button
        type="submit"
        aria-label="退出登录"
        title={collapsed ? "退出登录" : undefined}
        className={cn(
          variant === "text" ? "btn btn-secondary min-h-11" : "icon-button",
          !className && variant === "text" && "w-full",
          className,
        )}
      >
        <LogoutIcon size={15} />{variant === "text" && "退出登录"}
      </button>
    </form>
    {confirmation && <Confirm title="退出前检查本机记录" danger={false} confirmLabel="保留本机记录并退出"
      message={confirmation === "pending"
        ? "此设备还有未同步的随记。退出后暂停同步，重新登录原账号后继续；本机记录会保留，清除网站数据会使其丢失。可取消退出并先导出本机备份。"
        : "暂时无法检查本机是否有未同步记录。退出不会主动删除待同步队列；请勿清理网站数据，可取消退出并先检查随记。"}
      onCancel={() => setConfirmation(null)} onConfirm={proceed} />}
    </>
  );
}
