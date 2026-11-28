"use client";

import { useEffect, useState } from "react";
import { MoonIcon, SunIcon } from "@/components/icons";
import { setThemePreference } from "@/lib/theme";

export function ThemeToggle() {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    const sync = () => setDark(root.dataset.theme ? root.dataset.theme === "dark" : media?.matches ?? false);
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    media?.addEventListener("change", sync);
    return () => {
      observer.disconnect();
      media?.removeEventListener("change", sync);
    };
  }, []);

  const label = dark ? "切换到浅色模式" : "切换到深色模式";
  return <button type="button" className="icon-button" aria-label={label} title={label} onClick={() => {
    setThemePreference(dark ? "light" : "dark");
    setDark(!dark);
  }}>
    {dark ? <SunIcon size={15} /> : <MoonIcon size={15} />}
  </button>;
}
