"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";

const START = "pc:nav-start";

// Next Link cancels the native click. Its onNavigate and router.push use this event.
export function startNavigationProgress() {
  window.dispatchEvent(new Event(START));
}

function onClick(event: MouseEvent) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
    event.shiftKey || event.altKey || !(event.target instanceof Element)) return;

  const link = event.target.closest<HTMLAnchorElement>("a[href]");
  if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;

  const { origin, pathname, search, protocol } = link;
  if ((protocol !== "https:" && protocol !== "http:") || origin !== location.origin) return;
  if (pathname !== location.pathname || search !== location.search) startNavigationProgress();
}

function ProgressBar() {
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const [state, setState] = useState<"idle" | "loading" | "done">("idle");
  const timer = useRef<number | undefined>(undefined);

  const finish = useCallback(() => {
    if (!document.documentElement.dataset.navigating) return;
    delete document.documentElement.dataset.navigating;
    window.clearTimeout(timer.current);
    setState("done");
    timer.current = window.setTimeout(() => setState("idle"), 300);
  }, []);

  useEffect(() => {
    finish();
  }, [pathname, query, finish]);

  useEffect(() => {
    function start() {
      window.clearTimeout(timer.current);
      document.documentElement.dataset.navigating = "true";
      setState("loading");
      timer.current = window.setTimeout(finish, 12_000);
    }
    document.addEventListener("click", onClick);
    window.addEventListener(START, start);
    window.addEventListener("pageshow", finish);
    window.addEventListener("popstate", finish);
    return () => {
      document.removeEventListener("click", onClick);
      window.removeEventListener(START, start);
      window.removeEventListener("pageshow", finish);
      window.removeEventListener("popstate", finish);
      window.clearTimeout(timer.current);
      delete document.documentElement.dataset.navigating;
    };
  }, [finish]);

  return (
    <div className="nav-progress" data-state={state}
      role={state === "loading" ? "progressbar" : undefined}
      aria-label={state === "loading" ? "页面加载中" : undefined} />
  );
}

export function NavigationProgress() {
  return <Suspense fallback={null}><ProgressBar /></Suspense>;
}
