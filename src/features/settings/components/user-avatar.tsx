"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { isLocalAvatarUrl, safeAvatarUrl } from "@/lib/validation";

export function UserAvatar({
  userId,
  name,
  email,
  avatarUrl,
  size = 30,
  className,
}: {
  userId?: string;
  name?: string | null;
  email: string;
  avatarUrl?: string | null;
  size?: number;
  className?: string;
}) {
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const initial = (name?.trim() || email.trim() || "?").slice(0, 1).toUpperCase();
  const safeUrl = safeAvatarUrl(avatarUrl);
  const src = safeUrl && isLocalAvatarUrl(safeUrl)
    ? userId ? `${safeUrl}&expectedUserId=${encodeURIComponent(userId)}` : null
    : safeUrl;
  const fontSize = Math.max(11, Math.round(size * 0.42));
  const showImage = Boolean(src && brokenUrl !== src);

  useEffect(() => {
    if (!src) return;
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setLoadedUrl(src);
    }
  }, [src]);

  return (
    <span
      aria-hidden
      className={cn(
        "relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full ring-1 ring-border/75 select-none",
        className,
      )}
      style={{ width: size, height: size }}
    >
      <span
        className="user-avatar-fallback grid size-full place-items-center font-mono font-semibold leading-none"
        style={{ fontSize }}
      >
        {initial}
      </span>
      {showImage && src && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={imgRef}
          src={src}
          alt=""
          width={size}
          height={size}
          fetchPriority="high"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setLoadedUrl(src)}
          onError={() => setBrokenUrl(src)}
          className={cn(
            "absolute inset-0 size-full object-cover transition-opacity duration-150",
            loadedUrl === src ? "opacity-100" : "opacity-0",
          )}
        />
      )}
    </span>
  );
}
