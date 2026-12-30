import { act, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { resetKey } from "@/lib/session-reset";
import { SessionBoundary } from "./session-boundary";

it("hides a signed-out user's page and leaves other accounts alone", () => {
  const page = render(<SessionBoundary userId="a">私人内容</SessionBoundary>);
  const logout = (owner: string) => act(() => {
    window.dispatchEvent(new StorageEvent("storage", { key: resetKey, newValue: owner + ":123" }));
  });
  logout("b");
  expect(screen.getByText("私人内容")).toBeVisible();
  logout("a");
  expect(screen.queryByText("私人内容")).toBeNull();
  expect(screen.getByRole("button", { name: "重新加载" })).toBeVisible();
  page.rerender(<SessionBoundary userId="b">新账号</SessionBoundary>);
  expect(screen.getByText("新账号")).toBeVisible();
});
