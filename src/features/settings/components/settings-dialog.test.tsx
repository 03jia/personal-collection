import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SettingsDialog } from "./settings-dialog";
import type { PublicSettings } from "../types";

vi.mock("../actions", () => ({
  addAiAccountAction: vi.fn(),
  deleteAiAccountAction: vi.fn(),
  getAiSettingsAction: vi.fn(),
  refreshAiModelsAction: vi.fn(),
  setActiveAiAccountAction: vi.fn(),
  testAiAccountAction: vi.fn(),
  updateAiModelAction: vi.fn(),
  updateAiPromptAction: vi.fn(),
  updateProfileAction: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

const settings: PublicSettings = {
  displayName: null,
  avatarUrl: null,
  aiPrompt: null,
  aiActiveAccountId: null,
  aiAccounts: [],
};

describe("SettingsDialog", () => {
  it("数据 Tab 提供 JSON 与 HTML 两个下载入口", async () => {
    const user = userEvent.setup();
    render(<SettingsDialog email="me@example.com" settings={settings} onClose={vi.fn()} />);

    await user.click(screen.getByRole("tab", { name: "数据" }));

    const json = screen.getByRole("link", { name: /完整备份/ });
    const html = screen.getByRole("link", { name: /浏览器书签/ });

    expect(json).toHaveAttribute("href", "/api/export?format=json");
    expect(html).toHaveAttribute("href", "/api/export?format=html");
  });

  it("切换到 AI 设置后数据入口不再显示", async () => {
    const user = userEvent.setup();
    render(<SettingsDialog email="me@example.com" settings={settings} onClose={vi.fn()} />);

    await user.click(screen.getByRole("tab", { name: "数据" }));
    await user.click(screen.getByRole("tab", { name: "AI 设置" }));

    expect(screen.queryByRole("link", { name: /完整备份/ })).not.toBeInTheDocument();
    expect(within(document.body).getByText("DeepSeek 账户")).toBeInTheDocument();
  });
});
