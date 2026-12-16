"use client";

import { useEffect, useRef, useState } from "react";

/** 仅手机端（<768px）顶栏第二行吸顶胶囊容器；向下滚动后切换为毛玻璃悬浮胶囊。 */
export function MobileTagBar({ children }: { children: React.ReactNode }) {
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setStuck(!entry.isIntersecting);
      },
      { rootMargin: "-56px 0px 0px 0px", threshold: 0 },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <div ref={sentinelRef} className="mobile-tag-sentinel" aria-hidden />
      <div className="mobile-tag-bar-wrap" data-stuck={stuck ? "true" : "false"}>
        <div className="mobile-tag-bar">{children}</div>
      </div>
    </>
  );
}
