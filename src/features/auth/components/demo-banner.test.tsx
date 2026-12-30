import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  logoutAction: vi.fn(async () => {}),
  clearCollectionCache: vi.fn(),
  clearMemoCache: vi.fn(),
  clearMemoDrafts: vi.fn(),
}));

vi.mock("@/features/auth/actions", () => ({
  logoutAction: mocks.logoutAction,
}));
vi.mock("@/features/collection/components/collection-cache", () => ({
  clearCollectionCache: mocks.clearCollectionCache,
}));
vi.mock("@/features/memos/components/memo-cache", () => ({
  clearMemoCache: mocks.clearMemoCache,
}));
vi.mock("@/features/memos/draft-storage", () => ({
  clearMemoDrafts: mocks.clearMemoDrafts,
}));

import { DemoBanner } from "./demo-banner";

describe("DemoBanner", () => {
  beforeEach(() => vi.clearAllMocks());

  it("renders status copy and a logout button that clears client caches on submit", () => {
    render(<DemoBanner userId="demo" />);

    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("演示模式 · 仅支持浏览，可打开编辑器体验但不会保存");
    expect(status).toHaveTextContent("演示模式 · 仅浏览，不会保存改动");

    const exitButton = screen.getByRole("button", { name: "退出登录" });
    expect(exitButton).toBeInTheDocument();

    const form = exitButton.closest("form");
    expect(form).not.toBeNull();
    fireEvent.submit(form!);

    expect(mocks.clearCollectionCache).toHaveBeenCalledTimes(1);
    expect(mocks.clearMemoCache).toHaveBeenCalledTimes(1);
    expect(mocks.clearMemoDrafts).toHaveBeenCalledTimes(1);
  });
});
