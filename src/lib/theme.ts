"use client";

import { readPreference, removePreference, writePreference } from "@/lib/preferences";

export type ThemePreference = "system" | "light" | "dark";

export const THEME_KEY = "pc.theme";

const THEME_VALUES = ["system", "light", "dark"] as const;

export function getThemePreference(): ThemePreference {
  return readPreference(THEME_KEY, THEME_VALUES, "system");
}

export function setThemePreference(value: ThemePreference): void {
  if (value === "system") {
    removePreference(THEME_KEY);
    delete document.documentElement.dataset.theme;
    return;
  }

  writePreference(THEME_KEY, value);
  document.documentElement.dataset.theme = value;
}
