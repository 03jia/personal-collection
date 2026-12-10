import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsDialog } from "./settings-dialog";
import type { PublicSettings } from "../types";
import * as settingsActions from "../actions";
import {
  clearCollectionCache,
  getCollectionCache,
  setCollectionCache,
} from "@/features/collection/components/collection-cache";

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

const navigation = vi.hoisted(() => ({ refresh: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: navigation.refresh }),
}));

const settings: PublicSettings = {
  displayName: null,
  avatarUrl: null,
  aiPrompt: null,
  aiActiveAccountId: null,
  aiAccounts: [],
};

describe("SettingsDialog", () => {
  beforeEach(() => {
    clearCollectionCache();
    window.localStorage.clear();
    delete document.documentElement.dataset.theme;
  });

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

  it("外观选项立即应用并保存在本机", async () => {
    const user = userEvent.setup();
    render(<SettingsDialog email="me@example.com" settings={settings} onClose={vi.fn()} />);

    const group = screen.getByRole("group", { name: "外观" });
    await user.click(within(group).getByRole("button", { name: "深色" }));

    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(window.localStorage.getItem("pc.theme")).toBe("dark");
    expect(within(group).getByRole("button", { name: "深色" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("保存资料不会清空收藏缓存", async () => {
    vi.mocked(settingsActions.updateProfileAction).mockResolvedValue({ ok: true });
    setCollectionCache("cache-key", { items: [], total: 0, pages: 1 });
    const user = userEvent.setup();
    render(<SettingsDialog email="me@example.com" settings={settings} onClose={vi.fn()} />);

    await user.type(screen.getByLabelText("显示名称"), "新的名字");
    await user.click(screen.getByRole("button", { name: "保存资料" }));

    await waitFor(() =>
      expect(settingsActions.updateProfileAction).toHaveBeenCalledTimes(1),
    );
    expect(getCollectionCache("cache-key")).toBeDefined();
  });

  it("保存资料只使用 Action 返回的页面，不再额外刷新", async () => {
    navigation.refresh.mockClear();
    vi.mocked(settingsActions.updateProfileAction).mockClear();
    vi.mocked(settingsActions.updateProfileAction).mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    render(<SettingsDialog email="me@example.com" settings={settings} onClose={vi.fn()} />);

    await user.type(screen.getByLabelText("显示名称"), "新的名字");
    await user.click(screen.getByRole("button", { name: "保存资料" }));

    await waitFor(() =>
      expect(settingsActions.updateProfileAction).toHaveBeenCalledTimes(1),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(navigation.refresh).not.toHaveBeenCalled();
  });
});
