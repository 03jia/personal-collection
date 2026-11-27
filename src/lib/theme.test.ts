import { beforeEach, describe, expect, it, vi } from "vitest";
import { getThemePreference, setThemePreference } from "./theme";

describe("theme preference", () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.theme;
    vi.restoreAllMocks();
  });

  it("defaults to system when nothing is stored", () => {
    expect(getThemePreference()).toBe("system");
  });

  it("reads light and dark preferences", () => {
    window.localStorage.setItem("pc.theme", "light");
    expect(getThemePreference()).toBe("light");

    window.localStorage.setItem("pc.theme", "dark");
    expect(getThemePreference()).toBe("dark");
  });

  it("falls back to system for an invalid value", () => {
    window.localStorage.setItem("pc.theme", "sepia");
    expect(getThemePreference()).toBe("system");
  });

  it("sets the document attribute and stores light/dark", () => {
    setThemePreference("dark");
    expect(window.localStorage.getItem("pc.theme")).toBe("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");

    setThemePreference("light");
    expect(window.localStorage.getItem("pc.theme")).toBe("light");
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("removes the stored value and attribute for system", () => {
    setThemePreference("dark");
    setThemePreference("system");

    expect(window.localStorage.getItem("pc.theme")).toBeNull();
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it("does not throw when localStorage is unavailable", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage disabled");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage disabled");
    });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("storage disabled");
    });

    expect(getThemePreference()).toBe("system");
    expect(() => setThemePreference("dark")).not.toThrow();
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(() => setThemePreference("system")).not.toThrow();
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });
});
