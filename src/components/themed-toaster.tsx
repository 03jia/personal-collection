"use client";

import { useEffect, useState } from "react";
import { Toaster } from "sonner";

type Theme = "light" | "dark" | "system";

function currentTheme(): Theme {
  const value = document.documentElement.dataset.theme;
  return value === "light" || value === "dark" ? value : "system";
}

export function ThemedToaster() {
  const [theme, setTheme] = useState<Theme>("system");

  useEffect(() => {
    const root = document.documentElement;
    setTheme(currentTheme());

    const observer = new MutationObserver(() => {
      setTheme(currentTheme());
    });
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] });

    return () => observer.disconnect();
  }, []);

  // Bottom offsets read CSS variables from layout.css so toasts clear the mobile bottom nav.
  return (
    <Toaster
      position="bottom-right"
      theme={theme}
      offset={{ bottom: "var(--toast-offset-bottom, 24px)" }}
      mobileOffset={{ bottom: "var(--toast-offset-bottom-mobile, 16px)" }}
    />
  );
}
