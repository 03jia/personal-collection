import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SkillDiscovery } from "./skill-discovery";

const mocks = vi.hoisted(() => ({
  search: vi.fn(),
  detail: vi.fn(),
  saveState: vi.fn(),
  notifyFailure: vi.fn(),
}));

vi.mock("../read-skills", () => ({
  readSkillSearch: mocks.search,
  readSkillDetail: mocks.detail,
  readSkillSaveState: mocks.saveState,
}));
vi.mock("@/lib/action-feedback", () => ({ notifyFailure: mocks.notifyFailure }));

const result = { id: "tdd", source: "example/skills", skillId: "tdd", name: "Test First", installs: 11 };
const second = { ...result, id: "design", skillId: "design", name: "Design Review" };
const props = {
  userId: "user-1",
  savedExternalIds: [],
  draft: "",
  onPickKeyword: vi.fn(),
  onOpenDetail: vi.fn(),
};

describe("SkillDiscovery reads", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
  });

  it("isolates history per account, leaves legacy history private, and clears only the active account", async () => {
    localStorage.setItem("collection.skill-search-history", JSON.stringify(["旧账号查询"]));
    mocks.search.mockResolvedValue({ ok: true, results: [] });
    const first = render(<SkillDiscovery {...props} request={{ keyword: "甲的查询", id: 1 }} />);
    expect(await screen.findByRole("button", { name: "甲的查询" })).toBeVisible();
    expect(screen.queryByText("旧账号查询")).toBeNull();
    first.unmount();
    const secondAccount = render(<SkillDiscovery {...props} userId="user-2" request={{ keyword: "乙的查询", id: 2 }} />);
    expect(await screen.findByRole("button", { name: "乙的查询" })).toBeVisible();
    expect(screen.queryByText("甲的查询")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "清空" }));
    secondAccount.unmount();
    render(<SkillDiscovery {...props} request={null} />);
    expect(screen.getByRole("button", { name: "甲的查询" })).toBeVisible();
    expect(screen.queryByText("乙的查询")).toBeNull();
  });

  it("does not open stale detail after submitting a new discovery search", async () => {
    const pending = Promise.withResolvers<unknown>();
    mocks.detail.mockReturnValue(pending.promise);
    mocks.search.mockResolvedValueOnce({ ok: true, results: [result] }).mockResolvedValueOnce({ ok: true, results: [second] });
    const view = render(<SkillDiscovery {...props} library={[]} request={{ keyword: "first", id: 1 }} />);
    await userEvent.click(await screen.findByRole("button", { name: "查看详情" }));
    view.rerender(<SkillDiscovery {...props} library={[]} request={{ keyword: "second", id: 2 }} />);
    expect(await screen.findByText(second.name)).toBeVisible();
    await act(async () => pending.resolve({ ok: true, detail: result }));
    expect(props.onOpenDetail).not.toHaveBeenCalled();
  });

  it("retains the previous results while searching and ignores an older response", async () => {
    let resolveOld: (result: unknown) => void = () => {};
    mocks.search
      .mockResolvedValueOnce({ ok: true, results: [result] })
      .mockReturnValueOnce(new Promise((resolve) => { resolveOld = resolve; }))
      .mockResolvedValueOnce({ ok: true, results: [second] });
    const discovery = render(<SkillDiscovery {...props} request={{ keyword: "first", id: 1 }} />);
    expect(await screen.findByText("Test First")).toBeVisible();

    discovery.rerender(<SkillDiscovery {...props} request={{ keyword: "older", id: 2 }} />);
    expect(screen.getByText("Test First")).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("正在搜索…");
    discovery.rerender(<SkillDiscovery {...props} request={{ keyword: "latest", id: 3 }} />);
    expect(await screen.findByText("Design Review")).toBeVisible();

    await act(async () => resolveOld({ ok: true, results: [result] }));
    expect(screen.getByText("Design Review")).toBeVisible();
    expect(screen.queryByText("Test First")).not.toBeInTheDocument();
    expect(mocks.search.mock.calls).toEqual([
      [props.userId, "first"],
      [props.userId, "older"],
      [props.userId, "latest"],
    ]);
  });

  it("uses the complete library to check saved state without another GET", async () => {
    mocks.search.mockResolvedValue({ ok: true, results: [result] });
    mocks.detail.mockResolvedValue({ ok: true, detail: result });
    render(<SkillDiscovery {...props} library={[]} request={{ keyword: "tdd", id: 1 }} />);
    await userEvent.click(await screen.findByRole("button", { name: "查看详情" }));
    expect(mocks.saveState).not.toHaveBeenCalled();
    expect(props.onOpenDetail).toHaveBeenCalledWith({ detail: result, existing: null });
  });

  it("does not open editable defaults when discovery cannot load the saved state", async () => {
    const failure = { ok: false, message: "加载失败，请检查网络后重试" };
    mocks.search.mockResolvedValue({ ok: true, results: [result] });
    mocks.detail.mockResolvedValue({ ok: true, detail: { source: result.source, skillId: result.skillId } });
    mocks.saveState.mockResolvedValue(failure);
    const user = userEvent.setup();
    render(<SkillDiscovery {...props} request={{ keyword: "tdd", id: 1 }} />);

    await user.click(await screen.findByRole("button", { name: "查看详情" }));

    expect(mocks.saveState).toHaveBeenCalledExactlyOnceWith(props.userId, result.source, result.skillId);
    expect(mocks.notifyFailure).toHaveBeenCalledExactlyOnceWith(failure);
    expect(props.onOpenDetail).not.toHaveBeenCalled();
  });
});
