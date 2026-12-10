import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsDialog } from "./settings-dialog";
import type { AiSettings, PublicSettings } from "../types";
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
};

const emptyAi: AiSettings = { accounts: [], activeId: null, prompt: null };
const savedAi: AiSettings = {
  accounts: [
    {
      id: "acc-1",
      label: "个人账户",
      keyHint: "abcd",
      model: "deepseek-chat",
      models: ["deepseek-chat"],
      createdAt: "2026-12-01T00:00:00.000Z",
    },
  ],
  activeId: "acc-1",
  prompt: "只写一句",
};

describe("SettingsDialog", () => {
  beforeEach(() => {
    clearCollectionCache();
    window.localStorage.clear();
    delete document.documentElement.dataset.theme;
    navigation.refresh.mockClear();
    vi.mocked(settingsActions.getAiSettingsAction).mockReset().mockResolvedValue({ ok: true, value: emptyAi });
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
    expect(await within(document.body).findByText("DeepSeek 账户")).toBeInTheDocument();
  });

  it("只在打开 AI 设置时读取一次账户与 Prompt，读取中原位显示加载态", async () => {
    let resolve!: (value: Awaited<ReturnType<typeof settingsActions.getAiSettingsAction>>) => void;
    vi.mocked(settingsActions.getAiSettingsAction).mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const user = userEvent.setup();
    render(<SettingsDialog email="me@example.com" settings={settings} onClose={vi.fn()} />);
    expect(settingsActions.getAiSettingsAction).not.toHaveBeenCalled();

    await user.click(screen.getByRole("tab", { name: "AI 设置" }));
    expect(screen.getByRole("status")).toHaveTextContent("正在读取 AI 设置");
    expect(settingsActions.getAiSettingsAction).toHaveBeenCalledTimes(1);

    await act(async () => resolve({ ok: true, value: savedAi }));
    expect(await screen.findByText("个人账户")).toBeInTheDocument();
    expect(screen.getByLabelText("用户 Prompt")).toHaveValue("只写一句");
    expect(screen.queryByLabelText("API Key")).not.toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "数据" }));
    await user.click(screen.getByRole("tab", { name: "AI 设置" }));
    expect(screen.getByText("个人账户")).toBeInTheDocument();
    expect(settingsActions.getAiSettingsAction).toHaveBeenCalledTimes(1);
  });

  it("以 AI 设置为初始分页打开时立即读取，没有账户时直接显示添加表单", async () => {
    render(<SettingsDialog email="me@example.com" settings={settings} initialTab="ai" onClose={vi.fn()} />);

    expect(await screen.findByLabelText("API Key")).toBeInTheDocument();
    expect(settingsActions.getAiSettingsAction).toHaveBeenCalledTimes(1);
  });

  it("读取失败时原位提示，重试后显示内容", async () => {
    vi.mocked(settingsActions.getAiSettingsAction)
      .mockResolvedValueOnce({ ok: false, message: "服务暂时不可用，请稍后再试" })
      .mockResolvedValueOnce({ ok: true, value: savedAi });
    const user = userEvent.setup();
    render(<SettingsDialog email="me@example.com" settings={settings} initialTab="ai" onClose={vi.fn()} />);

    expect(await screen.findByRole("alert")).toHaveTextContent("服务暂时不可用，请稍后再试");
    await user.click(screen.getByRole("button", { name: "重试" }));
    expect(await screen.findByText("个人账户")).toBeInTheDocument();
    expect(settingsActions.getAiSettingsAction).toHaveBeenCalledTimes(2);
  });

  it("请求本身出错时显示可读提示，不暴露原始异常", async () => {
    vi.mocked(settingsActions.getAiSettingsAction).mockRejectedValueOnce(new Error("Failed to fetch"));
    render(<SettingsDialog email="me@example.com" settings={settings} initialTab="ai" onClose={vi.fn()} />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("AI 设置读取失败，请检查网络后重试");
    expect(alert).not.toHaveTextContent("Failed to fetch");
  });

  it("AI 设置的写入不再触发整页刷新", async () => {
    vi.mocked(settingsActions.getAiSettingsAction).mockResolvedValue({ ok: true, value: savedAi });
    vi.mocked(settingsActions.updateAiPromptAction).mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    render(<SettingsDialog email="me@example.com" settings={settings} initialTab="ai" onClose={vi.fn()} />);

    const prompt = await screen.findByLabelText("用户 Prompt");
    await user.clear(prompt);
    await user.type(prompt, "两句以内");
    await user.click(screen.getByRole("button", { name: "保存 Prompt" }));

    await waitFor(() =>
      expect(settingsActions.updateAiPromptAction).toHaveBeenCalledWith({ prompt: "两句以内" }),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(navigation.refresh).not.toHaveBeenCalled();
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
