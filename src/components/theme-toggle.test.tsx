import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setThemePreference, THEME_KEY } from "@/lib/theme";
import { ThemeToggle } from "./theme-toggle";

describe("ThemeToggle", () => {
  let media: EventTarget & { matches: boolean };
  beforeEach(() => {
    localStorage.removeItem(THEME_KEY);
    delete document.documentElement.dataset.theme;
    media = Object.assign(new EventTarget(), { matches: false });
    vi.stubGlobal("matchMedia", vi.fn(() => media));
  });
  afterEach(() => {
    delete document.documentElement.dataset.theme;
    localStorage.removeItem(THEME_KEY);
    vi.unstubAllGlobals();
  });

  it("toggles the effective theme and persists the explicit local preference", async () => {
    media.matches = true;
    render(<ThemeToggle />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "切换到浅色模式" }));
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(localStorage.getItem(THEME_KEY)).toBe("light");
    await user.click(screen.getByRole("button", { name: "切换到深色模式" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem(THEME_KEY)).toBe("dark");
  });

  it("syncs both instances with settings and follows system changes only in system mode", async () => {
    render(<><ThemeToggle /><ThemeToggle /></>);
    act(() => setThemePreference("dark"));
    await waitFor(() => expect(screen.getAllByRole("button", { name: "切换到浅色模式" })).toHaveLength(2));
    act(() => media.dispatchEvent(new Event("change")));
    expect(screen.getAllByRole("button", { name: "切换到浅色模式" })).toHaveLength(2);
    act(() => setThemePreference("system"));
    await waitFor(() => expect(screen.getAllByRole("button", { name: "切换到深色模式" })).toHaveLength(2));
    act(() => { media.matches = true; media.dispatchEvent(new Event("change")); });
    expect(screen.getAllByRole("button", { name: "切换到浅色模式" })).toHaveLength(2);
  });

  it("removes system listeners when unmounted", () => {
    const remove = vi.spyOn(media, "removeEventListener");
    const { unmount } = render(<ThemeToggle />);
    unmount();
    expect(remove).toHaveBeenCalledWith("change", expect.any(Function));
  });
});
