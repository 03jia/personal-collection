import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  clearCollectionCache,
  getCollectionCache,
  setCollectionCache,
} from "@/features/collection/components/collection-cache";

const mocks = vi.hoisted(() => ({
  copyText: vi.fn(),
  saveSkillAction: vi.fn(),
  updateSavedSkillAction: vi.fn(),
  readSavedSkillDetail: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: mocks.success, error: mocks.error }),
}));
vi.mock("@/lib/clipboard", () => ({ copyText: mocks.copyText }));
vi.mock("@/features/settings/actions", () => ({ generateSkillIntroAction: vi.fn() }));
vi.mock("../actions", () => ({
  saveSkillAction: mocks.saveSkillAction,
  updateSavedSkillAction: mocks.updateSavedSkillAction,
}));
vi.mock("../read-skills", () => ({ readSavedSkillDetail: mocks.readSavedSkillDetail }));
vi.mock("@/features/sites/actions", () => ({ createFolderAction: vi.fn() }));

import { SkillDrawer, type SkillDetailData } from "./skill-drawer";

const detail: SkillDetailData = {
  source: "mattpocock/skills",
  skillId: "tdd",
  name: "tdd",
  summary: null,
  installCommand: "npx skills add mattpocock/skills --skill tdd",
  installs: 10,
  stars: "1.2k",
  firstSeen: "2026-01-01",
  repository: "https://github.com/mattpocock/skills",
  skillMd: "# TDD\n\nWrite the test first.",
  detailUrl: "https://www.skills.sh/mattpocock/skills/tdd",
  partial: false,
};

function renderDrawer() {
  return render(
    <SkillDrawer userId="user-1"
      detail={detail}
      folders={[]}
      suggestions={[]}
      existing={null}
      onClose={vi.fn()}
    />,
  );
}

const library = { userId: "user-1", id: "skill-1", updatedAt: "2026-01-01T00:00:00.000Z" };
const existing = { id: library.id, folderId: null, tags: ["开发"], note: "初始备注" };

function renderSavedDrawer(saved = library) {
  return render(
    <SkillDrawer userId="user-1"
      detail={{ ...detail, skillMd: null }}
      folders={[]}
      suggestions={[]}
      existing={existing}
      library={saved}
      onClose={vi.fn()}
    />,
  );
}

describe("SkillDrawer SKILL.md copy", () => {
  beforeEach(() => {
    clearCollectionCache();
    vi.clearAllMocks();
    mocks.copyText.mockResolvedValue(true);
    mocks.saveSkillAction.mockResolvedValue({ ok: true, id: "b1", bookmark: { id: "b1" } });
  });

  it("copies the SKILL.md snapshot", async () => {
    const user = userEvent.setup();
    renderDrawer();

    await user.click(screen.getByRole("button", { name: "复制 SKILL.md" }));

    await waitFor(() => {
      expect(mocks.copyText).toHaveBeenCalledWith(detail.skillMd);
    });
    expect(mocks.success).toHaveBeenCalledWith("SKILL.md 已复制");
  });

  it("hides the copy button when there is no SKILL.md", () => {
    render(
      <SkillDrawer userId="user-1"
        detail={{ ...detail, skillMd: null }}
        folders={[]}
        suggestions={[]}
        existing={null}
        onClose={vi.fn()}
      />,
    );

    expect(screen.queryByRole("button", { name: "复制 SKILL.md" })).not.toBeInTheDocument();
  });

  it("clears the collection cache after saving a skill", async () => {
    setCollectionCache("cache-key", { items: [], total: 0, pages: 1 });
    const user = userEvent.setup();
    renderDrawer();

    await user.click(screen.getByRole("button", { name: "保存到我的 Skills" }));

    await waitFor(() => expect(mocks.saveSkillAction).toHaveBeenCalledTimes(1));
    expect(getCollectionCache("cache-key")).toBeUndefined();
  });

  it("passes the list row through onSaved without a separate router refresh", async () => {
    mocks.refresh.mockClear();
    const onSaved = vi.fn();
    const user = userEvent.setup();
    render(
      <SkillDrawer userId="user-1"
        detail={detail}
        folders={[]}
        suggestions={[]}
        existing={null}
        onClose={vi.fn()}
        onSaved={onSaved}
      />,
    );

    await user.click(screen.getByRole("button", { name: "保存到我的 Skills" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledExactlyOnceWith({ id: "b1" }));
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});

describe("SkillDrawer saved Markdown", () => {
  beforeEach(() => {
    clearCollectionCache();
    vi.resetAllMocks();
    mocks.updateSavedSkillAction.mockResolvedValue({ ok: true });
  });

  it("opens with metadata and organizes the saved entry while Markdown loads", async () => {
    const response = new Promise(() => {});
    mocks.readSavedSkillDetail.mockReturnValue(response);
    const user = userEvent.setup();

    renderSavedDrawer();

    expect(screen.getByRole("heading", { name: "tdd" })).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("正在读取 SKILL.md");
    expect(screen.getByDisplayValue("初始备注")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "保存修改" }));
    expect(mocks.updateSavedSkillAction).toHaveBeenCalledExactlyOnceWith("user-1", library.id, {
      original: existing,
      folderId: null,
      tagNames: ["开发"],
      note: "初始备注",
    });
    expect(mocks.saveSkillAction).not.toHaveBeenCalled();
  });

  it("includes a typed tag when the user saves without pressing Enter", async () => {
    mocks.readSavedSkillDetail.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    renderSavedDrawer();
    await user.type(screen.getByLabelText("标签"), "效率");
    await user.click(screen.getByRole("button", { name: "保存修改" }));
    expect(mocks.updateSavedSkillAction).toHaveBeenCalledWith("user-1", library.id,
      expect.objectContaining({ tagNames: ["开发", "效率"], original: existing }));
  });

  it("locks note editing and generation only while the save is pending", async () => {
    const pending = Promise.withResolvers<unknown>();
    mocks.readSavedSkillDetail.mockReturnValue(new Promise(() => {}));
    mocks.updateSavedSkillAction.mockReturnValueOnce(pending.promise);
    const user = userEvent.setup();
    renderSavedDrawer();
    await user.click(screen.getByRole("button", { name: "保存修改" }));
    expect(screen.getByLabelText("备注")).toBeDisabled();
    expect(screen.getByRole("button", { name: "AI 生成备注" })).toBeDisabled();
    await act(async () => pending.resolve({ ok: false, message: "保存失败" }));
    expect(screen.getByLabelText("备注")).toBeEnabled();
    expect(screen.getByLabelText("备注")).toHaveValue("初始备注");
    expect(screen.getByRole("button", { name: "AI 生成备注" })).toBeEnabled();
  });

  it("deduplicates a pending read and reuses its result after reopening", async () => {
    let resolveRead: (result: unknown) => void = () => {};
    mocks.readSavedSkillDetail.mockReturnValue(new Promise((resolve) => { resolveRead = resolve; }));
    renderSavedDrawer().unmount();
    const drawer = renderSavedDrawer();
    expect(mocks.readSavedSkillDetail).toHaveBeenCalledExactlyOnceWith(library.userId, library.id);

    resolveRead({ ok: true, skillMd: "# 保存的正文", updatedAt: library.updatedAt });
    expect(await screen.findByText("# 保存的正文")).toBeVisible();

    drawer.unmount();
    renderSavedDrawer();
    expect(screen.getByText("# 保存的正文")).toBeVisible();
    expect(mocks.readSavedSkillDetail).toHaveBeenCalledTimes(1);
  });

  it("drops a late response after clearing the collection cache", async () => {
    let resolveOld: (result: unknown) => void = () => {};
    mocks.readSavedSkillDetail
      .mockReturnValueOnce(new Promise((resolve) => { resolveOld = resolve; }))
      .mockResolvedValueOnce({ ok: true, skillMd: "# 新正文", updatedAt: library.updatedAt });
    const drawer = renderSavedDrawer();

    act(() => clearCollectionCache());
    expect(await screen.findByText("# 新正文")).toBeVisible();
    await act(async () => resolveOld({ ok: true, skillMd: "# 旧正文", updatedAt: library.updatedAt }));
    expect(screen.queryByText("# 旧正文")).not.toBeInTheDocument();

    drawer.unmount();
    renderSavedDrawer();
    expect(screen.getByText("# 新正文")).toBeVisible();
    expect(mocks.readSavedSkillDetail).toHaveBeenCalledTimes(2);
  });

  it("isolates cached Markdown by account and version", async () => {
    const updatedAt = "2026-01-02T00:00:00.000Z";
    mocks.readSavedSkillDetail
      .mockResolvedValueOnce({ ok: true, skillMd: "# 账号一正文", updatedAt: library.updatedAt })
      .mockResolvedValueOnce({ ok: true, skillMd: "# 新版本正文", updatedAt })
      .mockResolvedValueOnce({ ok: true, skillMd: "# 账号二正文", updatedAt });
    const first = renderSavedDrawer();
    expect(await screen.findByText("# 账号一正文")).toBeVisible();
    first.unmount();
    const changed = renderSavedDrawer({ ...library, updatedAt });
    expect(await screen.findByText("# 新版本正文")).toBeVisible();
    changed.unmount();

    renderSavedDrawer({ ...library, userId: "user-2", updatedAt });

    expect(screen.queryByText("# 新版本正文")).not.toBeInTheDocument();
    expect(await screen.findByText("# 账号二正文")).toBeVisible();
    expect(mocks.readSavedSkillDetail).toHaveBeenCalledTimes(3);
  });

  it("allows retry after a temporary read failure", async () => {
    mocks.readSavedSkillDetail
      .mockResolvedValueOnce({ ok: false, message: "加载失败，请检查网络后重试" })
      .mockResolvedValueOnce({ ok: true, skillMd: "# 已恢复", updatedAt: library.updatedAt });
    const user = userEvent.setup();
    renderSavedDrawer();

    expect(await screen.findByRole("alert")).toHaveTextContent("加载失败");
    await user.click(screen.getByRole("button", { name: "重试" }));

    expect(await screen.findByText("# 已恢复")).toBeVisible();
    expect(mocks.readSavedSkillDetail).toHaveBeenCalledTimes(2);
  });

  it("does not repeat a request after authentication expires", async () => {
    mocks.readSavedSkillDetail.mockResolvedValueOnce({
      ok: false, code: "UNAUTHENTICATED", message: "登录状态已失效，请重新登录",
    });
    renderSavedDrawer();

    await waitFor(() => expect(screen.getByRole("button", { name: "保存修改" })).toBeDisabled());
    expect(mocks.error).toHaveBeenCalledWith("登录状态已失效", expect.anything());
    expect(mocks.readSavedSkillDetail).toHaveBeenCalledTimes(1);
  });

  it("closes on backdrop click when clean and confirms when note has unsaved edits", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const first = render(
      <SkillDrawer userId="user-1"
        detail={detail}
        folders={[]}
        suggestions={[]}
        existing={null}
        onClose={onClose}
      />,
    );

    const backdrop = screen.getByRole("dialog", { name: detail.name });
    expect(backdrop.parentElement).toBe(document.body);
    expect(backdrop).toHaveClass("modal-backdrop", "drawer-backdrop");
    fireEvent.pointerDown(backdrop);
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
    first.unmount();

    onClose.mockClear();
    render(
      <SkillDrawer userId="user-1"
        detail={detail}
        folders={[]}
        suggestions={[]}
        existing={null}
        onClose={onClose}
      />,
    );
    const secondBackdrop = screen.getByRole("dialog", { name: detail.name });
    await user.type(screen.getByPlaceholderText("备注：准备用这个技能做什么"), "新增未保存备注");
    fireEvent.pointerDown(secondBackdrop);
    fireEvent.click(secondBackdrop);
    expect(screen.getByText("放弃未保存的修改？")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "继续编辑" }));
    expect(screen.queryByText("放弃未保存的修改？")).not.toBeInTheDocument();

    fireEvent.pointerDown(secondBackdrop);
    fireEvent.click(secondBackdrop);
    await user.click(screen.getByRole("button", { name: "放弃" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
