"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { safeHttpUrl } from "@/lib/validation";

export function UserAvatar({
  name,
  email,
  avatarUrl,
  size = 30,
  className,
}: {
  name?: string | null;
  email: string;
  avatarUrl?: string | null;
  size?: number;
  className?: string;
}) {
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  const initial = (name?.trim() || email).slice(0, 1).toUpperCase();
  const src = safeHttpUrl(avatarUrl);

  if (src && brokenUrl !== src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        onError={() => setBrokenUrl(src)}
        className={cn("shrink-0 rounded-full object-cover", className)}
        style={{ width: size, height: size }}
      />
    );
  }

  return (
    <span
      aria-hidden
      className={cn(
        "grid shrink-0 place-items-center rounded-full bg-subtle font-mono text-[11px] font-semibold text-muted",
        className,
      )}
      style={{ width: size, height: size }}
    >
      {initial}
    </span>
  );
}
