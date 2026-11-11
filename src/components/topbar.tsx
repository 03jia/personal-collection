"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export function Topbar({ className, children }: { className?: string; children: React.ReactNode }) {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    function onScroll() {
      setScrolled(window.scrollY > 6);
    }
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      data-scrolled={scrolled}
      className={cn(
        "topbar sticky top-0 z-20 border-b border-border/80 bg-bg/80 backdrop-blur-xl",
        className,
      )}
    >
      {children}
    </header>
  );
}
