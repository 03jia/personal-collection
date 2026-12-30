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

import { readAiSettings } from "../reads";

vi.mock("../reads", () => ({ readAiSettings: vi.fn() }));
vi.mock("../actions", () => ({
  addAiAccountAction: vi.fn(),
  deleteAiAccountAction: vi.fn(),
  refreshAiModelsAction: vi.fn(),
  setActiveAiAccountAction: vi.fn(),
  testAiAccountAction: vi.fn(),
  updateAiModelAction: vi.fn(),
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
    vi.mocked(readAiSettings).mockReset().mockResolvedValue({ ok: true, value: emptyAi });
  });

  it("数据 Tab 提供 JSON 与 HTML 两个下载入口", async () => {
    const user = userEvent.setup();
    render(<SettingsDialog userId="u" email="me@example.com" settings={settings} onClose={vi.fn()} />);

    await user.click(screen.getByRole("tab", { name: "数据" }));

    const json = screen.getByRole("link", { name: /完整备份/ });
    const html = screen.getByRole("link", { name: /浏览器书签/ });

    expect(json).toHaveTextContent("网站、Skills、Prompts、术语");
    expect(json).toHaveAttribute("href", "/api/export?format=json&expectedUserId=u");
    expect(html).toHaveAttribute("href", "/api/export?format=html&expectedUserId=u");
  });

  it("切换到 AI 设置后数据入口不再显示", async () => {
    const user = userEvent.setup();
    render(<SettingsDialog userId="u" email="me@example.com" settings={settings} onClose={vi.fn()} />);

    await user.click(screen.getByRole("tab", { name: "数据" }));
    await user.click(screen.getByRole("tab", { name: "AI 设置" }));

    expect(screen.queryByRole("link", { name: /完整备份/ })).not.toBeInTheDocument();
    expect(await within(document.body).findByText("DeepSeek 账户")).toBeInTheDocument();
  });

  it("只在打开 AI 设置时读取一次账户与 Prompt，读取中原位显示加载态", async () => {
    let resolve!: (value: Awaited<ReturnType<typeof readAiSettings>>) => void;
    vi.mocked(readAiSettings).mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const user = userEvent.setup();
    render(<SettingsDialog userId="u" email="me@example.com" settings={settings} onClose={vi.fn()} />);
    expect(readAiSettings).not.toHaveBeenCalled();

    await user.click(screen.getByRole("tab", { name: "AI 设置" }));
    expect(screen.getByRole("status")).toHaveTextContent("正在读取 AI 设置");
    expect(readAiSettings).toHaveBeenCalledTimes(1);

    await act(async () => resolve({ ok: true, value: savedAi }));
    expect(await screen.findByText("个人账户")).toBeInTheDocument();
    expect(screen.queryByLabelText(/Prompt/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText("API Key")).not.toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "数据" }));
    await user.click(screen.getByRole("tab", { name: "AI 设置" }));
    expect(screen.getByText("个人账户")).toBeInTheDocument();
    expect(readAiSettings).toHaveBeenCalledTimes(1);
  });

  it("以 AI 设置为初始分页打开时立即读取，没有账户时直接显示添加表单", async () => {
    render(<SettingsDialog userId="u" email="me@example.com" settings={settings} initialTab="ai" onClose={vi.fn()} />);

    expect(await screen.findByLabelText("API Key")).toBeInTheDocument();
    expect(readAiSettings).toHaveBeenCalledTimes(1);
  });

  it("读取失败时原位提示，重试后显示内容", async () => {
    vi.mocked(readAiSettings)
      .mockResolvedValueOnce({ ok: false, message: "服务暂时不可用，请稍后再试" })
      .mockResolvedValueOnce({ ok: true, value: savedAi });
    const user = userEvent.setup();
    render(<SettingsDialog userId="u" email="me@example.com" settings={settings} initialTab="ai" onClose={vi.fn()} />);

    expect(await screen.findByRole("alert")).toHaveTextContent("服务暂时不可用，请稍后再试");
    await user.click(screen.getByRole("button", { name: "重试" }));
    expect(await screen.findByText("个人账户")).toBeInTheDocument();
    expect(readAiSettings).toHaveBeenCalledTimes(2);
  });

  it("请求本身出错时显示可读提示，不暴露原始异常", async () => {
    vi.mocked(readAiSettings).mockRejectedValueOnce(new Error("Failed to fetch"));
    render(<SettingsDialog userId="u" email="me@example.com" settings={settings} initialTab="ai" onClose={vi.fn()} />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("AI 设置读取失败，请检查网络后重试");
    expect(alert).not.toHaveTextContent("Failed to fetch");
  });

  it("AI 设置的写入不再触发整页刷新", async () => {
    vi.mocked(readAiSettings).mockResolvedValue({
      ok: true,
      value: {
        ...savedAi,
        accounts: [{ ...savedAi.accounts[0], models: ["deepseek-chat", "deepseek-reasoner"] }],
      },
    });
    vi.mocked(settingsActions.updateAiModelAction).mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    render(<SettingsDialog userId="u" email="me@example.com" settings={settings} initialTab="ai" onClose={vi.fn()} />);

    const select = await screen.findByLabelText("选择模型");
    expect(screen.queryByLabelText(/Prompt/)).not.toBeInTheDocument();
    await user.selectOptions(select, "deepseek-reasoner");

    await waitFor(() =>
      expect(settingsActions.updateAiModelAction).toHaveBeenCalledWith("u", { id: "acc-1", model: "deepseek-reasoner" }),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(navigation.refresh).not.toHaveBeenCalled();
  });

  it("外观选项立即应用并保存在本机", async () => {
    const user = userEvent.setup();
    render(<SettingsDialog userId="u" email="me@example.com" settings={settings} onClose={vi.fn()} />);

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
    vi.mocked(settingsActions.updateProfileAction).mockClear();
    vi.mocked(settingsActions.updateProfileAction).mockResolvedValue({ ok: true });
    setCollectionCache("cache-key", { items: [], total: 0, pages: 1 });
    const user = userEvent.setup();
    render(<SettingsDialog userId="u" email="me@example.com" settings={settings} onClose={vi.fn()} />);

    await user.type(screen.getByLabelText("显示名称"), "新的名字");
    await user.click(screen.getByRole("button", { name: "保存资料" }));

    await waitFor(() =>
      expect(settingsActions.updateProfileAction).toHaveBeenCalledTimes(1),
    );
    expect(getCollectionCache("cache-key")).toBeDefined();
  });

  it("断网时保留显示名称并允许重试", async () => {
    const save = vi.mocked(settingsActions.updateProfileAction).mockReset()
      .mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ ok: true });
    const user = userEvent.setup();
    render(<SettingsDialog userId="u" email="me@example.com" settings={settings} onClose={vi.fn()} />);
    const input = screen.getByLabelText("显示名称");
    await user.type(input, "新名字");
    await user.click(screen.getByRole("button", { name: "保存资料" }));
    expect(input).toHaveValue("新名字");
    await user.click(await screen.findByRole("button", { name: "保存资料" }));
    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenLastCalledWith("u", { displayName: "新名字", avatarUrl: null, original: settings });
  });

  it("用方向键和首尾键切换设置，焦点与当前面板一致", async () => {
    const user = userEvent.setup();
    render(<SettingsDialog userId="u" email="me@example.com" settings={settings} onClose={vi.fn()} />);
    await user.click(screen.getByRole("tab", { name: "个人资料" }));
    for (const [key, name] of [["ArrowLeft", "数据"], ["ArrowRight", "个人资料"], ["End", "数据"], ["Home", "个人资料"]]) {
      await user.keyboard("{" + key + "}");
      expect(screen.getByRole("tab", { name, selected: true })).toHaveFocus();
      expect(screen.getByRole("tabpanel", { name })).toBeVisible();
    }
  });

  it("保存资料只使用 Action 返回的页面，不再额外刷新", async () => {
    navigation.refresh.mockClear();
    vi.mocked(settingsActions.updateProfileAction).mockClear();
    vi.mocked(settingsActions.updateProfileAction).mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    render(<SettingsDialog userId="u" email="me@example.com" settings={settings} onClose={vi.fn()} />);

    await user.type(screen.getByLabelText("显示名称"), "新的名字");
    await user.click(screen.getByRole("button", { name: "保存资料" }));

    await waitFor(() =>
      expect(settingsActions.updateProfileAction).toHaveBeenCalledTimes(1),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(navigation.refresh).not.toHaveBeenCalled();
  });

  it("使用独立固定顶栏与内层滚动容器保持圆角对称", async () => {
    const user = userEvent.setup();
    render(<SettingsDialog userId="u" email="me@example.com" settings={settings} onClose={vi.fn()} />);

    const dialog = screen.getByRole("dialog", { name: "设置" });
    const panel = dialog.querySelector(".modal-panel--settings") as HTMLElement;
    expect(panel).not.toBeNull();
    const header = panel.querySelector(".settings-modal-header") as HTMLElement;
    const body = panel.querySelector(".settings-modal-body") as HTMLElement;
    expect(header).not.toBeNull();
    expect(body).not.toBeNull();
    expect(within(header).getByRole("tablist", { name: "设置分类" })).toBeInTheDocument();
    expect(within(body).getByLabelText("显示名称")).toBeInTheDocument();

    await user.click(within(header).getByRole("tab", { name: "数据" }));
    expect(within(body).getByRole("link", { name: /完整备份/ })).toBeInTheDocument();
  });

  it("修改昵称后意外关闭需要确认，继续编辑保留输入", async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<SettingsDialog userId="u" email="me@example.com"
      settings={{ displayName: null, avatarUrl: null }} onClose={onClose} />);
    await user.type(screen.getByLabelText("显示名称"), "输入中的名字");
    await user.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    await user.click(await screen.findByRole("button", { name: "继续编辑" }));
    expect(screen.getByLabelText("显示名称")).toHaveValue("输入中的名字");
    await user.click(screen.getByRole("button", { name: "关闭" }));
    await user.click(await screen.findByRole("button", { name: "放弃" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("不显示头像链接输入框，修改昵称保留本地上传头像，移除后保存则清空", async () => {
    vi.mocked(settingsActions.updateProfileAction).mockClear();
    vi.mocked(settingsActions.updateProfileAction).mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    render(
      <SettingsDialog
        userId="u"
        email="me@example.com"
        settings={{ displayName: "旧名字", avatarUrl: "/api/avatar?v=0123456789ab" }}
        onClose={vi.fn()}
      />,
    );

    expect(screen.queryByLabelText("头像链接")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "上传头像" })).toBeInTheDocument();

    const nameInput = screen.getByLabelText("显示名称");
    await user.clear(nameInput);
    await user.type(nameInput, "新名字");
    await user.click(screen.getByRole("button", { name: "保存资料" }));

    await waitFor(() =>
      expect(settingsActions.updateProfileAction).toHaveBeenCalledWith("u", {
        displayName: "新名字",
        avatarUrl: "/api/avatar?v=0123456789ab",
        original: { displayName: "旧名字", avatarUrl: "/api/avatar?v=0123456789ab" },
      }),
    );

    await user.click(screen.getByRole("button", { name: "移除" }));
    await user.click(await screen.findByRole("button", { name: "确认移除" }));
    await user.click(screen.getByRole("button", { name: "保存资料" }));

    await waitFor(() =>
      expect(settingsActions.updateProfileAction).toHaveBeenLastCalledWith("u", {
        displayName: "新名字",
        avatarUrl: null,
        original: { displayName: "新名字", avatarUrl: "/api/avatar?v=0123456789ab" },
      }),
    );
  });
});
