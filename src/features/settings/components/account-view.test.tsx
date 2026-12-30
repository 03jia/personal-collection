import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { AccountView } from "./account-view";
import type { PublicSettings } from "../types";

vi.mock("next/link", () => ({
  default: ({ prefetch, onNavigate, ...props }: React.ComponentProps<"a"> & {
    prefetch?: boolean;
    onNavigate?: () => void;
  }) => <a {...props} data-prefetch={String(prefetch)} onClick={onNavigate} />,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => "/me", useSearchParams: () => new URLSearchParams() }));
vi.mock("../reads", () => ({ readAiSettings: vi.fn(async () => ({ ok: true, value: { accounts: [], activeId: null, prompt: null } })) }));
vi.mock("../actions", () => ({ addAiAccountAction: vi.fn(), changePasswordAction: vi.fn(), deleteAiAccountAction: vi.fn(), refreshAiModelsAction: vi.fn(), setActiveAiAccountAction: vi.fn(), testAiAccountAction: vi.fn(), updateAiModelAction: vi.fn(), updateProfileAction: vi.fn() }));
vi.mock("@/features/auth/actions", () => ({ logoutAction: vi.fn() }));
vi.mock("@/features/collection/components/collection-cache", () => ({ clearCollectionCache: vi.fn() }));
vi.mock("@/features/memos/components/memo-cache", () => ({ clearMemoCache: vi.fn(), subscribeMemoCache: vi.fn() }));
vi.mock("@/features/memos/draft-storage", () => ({ clearMemoDrafts: vi.fn() }));
vi.mock("@/features/memos/local-outbox", () => ({ countLocalMemos: vi.fn(async () => 0) }));

const settings: PublicSettings = { displayName: "收藏者", avatarUrl: null };
beforeEach(() => { window.localStorage.clear(); delete document.documentElement.dataset.theme; });

it("leaves automatic navigation prefetch to the Dock instead of all five stats", () => {
  render(<AccountView userId="u" email="reader@example.com" settings={settings} memosInbox={0} />);
  const links = within(screen.getByLabelText("收藏库概览")).getAllByRole("link");
  expect(links.map(link => link.getAttribute("href"))).toEqual([
    "/sites", "/ai/skills", "/ai/prompts", "/ai/terms", "/memos",
  ]);
  for (const link of links) expect(link).toHaveAttribute("data-prefetch", "false");
});

it("opens each existing settings tab without duplicating its forms and renders library overview links", async () => {
  const user = userEvent.setup();
  render(
    <AccountView
      userId="u"
      email="reader@example.com"
      settings={settings}
      memosInbox={2}
      stats={{ sites: 14, skills: 6, prompts: 3, memos: 11, memosInbox: 2 }}
    />,
  );
  expect(screen.getByText("reader@example.com")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "收藏夹首页" }).querySelector(".brand-title")).toHaveTextContent("我的");

  const overview = screen.getByLabelText("收藏库概览");
  const sitesLink = within(overview).getByRole("link", { name: /网站/ });
  expect(sitesLink).toHaveAttribute("href", "/sites");
  expect(sitesLink).toHaveTextContent("14");
  const skillsLink = within(overview).getByRole("link", { name: /Skills/ });
  expect(skillsLink).toHaveAttribute("href", "/ai/skills");
  expect(skillsLink).toHaveTextContent("6");
  const promptsLink = within(overview).getByRole("link", { name: /Prompts/ });
  expect(promptsLink).toHaveAttribute("href", "/ai/prompts");
  expect(promptsLink).toHaveTextContent("3");
  const memosLink = within(overview).getByRole("link", { name: /随记/ });
  expect(memosLink).toHaveAttribute("href", "/memos");
  expect(memosLink).toHaveTextContent("11");
  expect(memosLink).toHaveTextContent("2 待办");

  const dock = within(screen.getByRole("navigation", { name: "主导航" }));
  expect(dock.getByRole("link", { name: "网站" })).toHaveAttribute("href", "/sites");
  expect(dock.getByRole("link", { name: "我的" })).toHaveAttribute("aria-current", "page");

  await user.click(screen.getByRole("button", { name: "编辑资料" }));
  const profileDialog = await screen.findByRole("dialog", { name: "设置" });
  expect(within(profileDialog).getByRole("tab", { name: "个人资料" })).toHaveAttribute("aria-selected", "true");
  await user.click(within(profileDialog).getByRole("button", { name: "关闭" }));

  for (const [label, tab] of [["个人资料", "个人资料"], ["AI 设置", "AI 设置"], ["账号安全", "安全"], ["数据与备份", "数据"]]) {
    await user.click(screen.getByRole("button", { name: label }));
    const dialog = await screen.findByRole("dialog", { name: "设置" });
    expect(within(dialog).getByRole("tab", { name: tab })).toHaveAttribute("aria-selected", "true");
    await user.click(within(dialog).getByRole("button", { name: "关闭" }));
  }
});

it("applies the chosen theme locally and reuses the PWA install guide", async () => {
  const user = userEvent.setup();
  render(
    <AccountView
      userId="u"
      email="reader@example.com"
      settings={settings}
      memosInbox={0}
      stats={{ sites: 0, skills: 0, prompts: 0, memos: 0, memosInbox: 0 }}
    />,
  );
  expect(within(screen.getByLabelText("收藏库概览")).queryByText(/待办/)).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "深色" }));
  expect(document.documentElement.dataset.theme).toBe("dark");
  expect(window.localStorage.getItem("pc.theme")).toBe("dark");
  expect(screen.getByText("安装应用")).toBeInTheDocument();
  expect(screen.getByText("查看安装方法")).toBeInTheDocument();
});

it("keeps the page theme buttons in sync after changing the theme inside settings", async () => {
  const user = userEvent.setup();
  render(<AccountView userId="u" email="reader@example.com" settings={settings} memosInbox={0} />);
  await user.click(screen.getByRole("button", { name: "个人资料" }));
  const dialog = await screen.findByRole("dialog", { name: "设置" });
  await user.click(within(dialog).getByRole("button", { name: "深色" }));
  await user.click(within(dialog).getByRole("button", { name: "关闭" }));
  const group = screen.getByRole("group", { name: "外观" });
  expect(within(group).getByRole("button", { name: "深色" })).toHaveAttribute("aria-pressed", "true");
  expect(within(group).getByRole("button", { name: "跟随系统" })).toHaveAttribute("aria-pressed", "false");
});
