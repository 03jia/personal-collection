import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readMemoDays } from "../reads";
import { MemoDatePicker } from "./memo-date-picker";

vi.mock("../reads", () => ({ readMemoDays: vi.fn() }));

const userId = "11111111-1111-4111-8111-111111111111";

describe("MemoDatePicker", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 29, 12));
    vi.mocked(readMemoDays).mockResolvedValue({ ok: true, days: [{ date: "2026-11-29", inbox: 2, total: 25 }], firstCreatedAt: new Date(2026, 10, 27, 23).toISOString() });
  });
  afterEach(() => vi.useRealTimers());

  it("clamps to the first month and navigates local counts without GET", async () => {
    const user = userEvent.setup();
    const createdAt = new Date(2026, 8, 30, 12).toISOString();
    const dataset = [{ id: "a", userId, createdAt, updatedAt: createdAt, status: "inbox" as const,
      title: null, body: "test", tags: [], sourceUrl: null, doneAt: null, pinnedAt: null }];
    render(<MemoDatePicker userId={userId} dataset={dataset} value="2025-01-01" onSelect={vi.fn()} onClose={vi.fn()} />);
    expect(await screen.findByText("本月 1 / 1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "上一月" })).toBeDisabled();
    for (const name of ["下一月", "下一月", "上一月", "上一月"]) {
      await user.click(screen.getByRole("button", { name }));
    }
    expect(screen.getByText("2026年9月")).toBeInTheDocument();
    expect(readMemoDays).not.toHaveBeenCalled();
  });

  it("shows full daily and monthly inbox/total counts and allows choosing an empty day", async () => {
    const onSelect = vi.fn();
    const user = userEvent.setup();
    render(<MemoDatePicker userId={userId} value="2026-11-29" onSelect={onSelect} onClose={vi.fn()} />);
    const dialog = within(await screen.findByRole("dialog"));
    const day = await dialog.findByRole("button", { name: "2026年11月29日，待办 2 / 总数 25" });
    expect(readMemoDays).toHaveBeenCalledWith(expect.objectContaining({ timeZone: expect.any(String) }), userId);
    expect(day).toHaveTextContent("2 / 25");
    expect(day).toHaveAttribute("aria-pressed", "true");
    expect(dialog.getByText("本月 2 / 25")).toBeInTheDocument();
    expect(dialog.queryByRole("button", { name: /2026年11月26日/ })).not.toBeInTheDocument();
    expect(dialog.queryByRole("button", { name: /2026年11月30日/ })).not.toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "上一月" })).toBeDisabled();
    expect(dialog.getByRole("button", { name: "下一月" })).toBeDisabled();
    expect(dialog.getAllByRole("button", { name: /2026年11月\d+日/ })).toHaveLength(3);
    await user.click(dialog.getByRole("button", { name: "2026年11月28日，待办 0 / 总数 0" }));
    expect(onSelect).toHaveBeenCalledWith("2026-11-28");
  });

  it("ignores late responses after switching month and clears the selected date", async () => {
    let finish!: (value: Awaited<ReturnType<typeof readMemoDays>>) => void;
    const firstCreatedAt = new Date(2026, 8, 13).toISOString();
    vi.mocked(readMemoDays).mockResolvedValueOnce({ ok: true, days: [], firstCreatedAt });
    vi.mocked(readMemoDays).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    vi.mocked(readMemoDays).mockResolvedValueOnce({ ok: true, days: [{ date: "2026-09-13", inbox: 3, total: 4 }], firstCreatedAt });
    const onSelect = vi.fn();
    const user = userEvent.setup();
    render(<MemoDatePicker userId={userId} value="2026-11-29" onSelect={onSelect} onClose={vi.fn()} />);
    await screen.findByRole("button", { name: "2026年11月29日，待办 0 / 总数 0" });
    await user.click(screen.getByRole("button", { name: "上一月" }));
    await user.click(screen.getByRole("button", { name: "上一月" }));
    expect(await screen.findByRole("button", { name: "2026年9月13日，待办 3 / 总数 4" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: /2026年9月12日/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "上一月" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "下一月" })).toBeEnabled();
    await act(async () => { finish({ ok: true, days: [{ date: "2026-10-29", inbox: 9, total: 99 }], firstCreatedAt }); });
    expect(screen.getByText("本月 3 / 4")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "不限日期" }));
    expect(onSelect).toHaveBeenCalledWith(undefined);
  });

  it("shows an empty state without selectable dates or month navigation when there are no memos", async () => {
    vi.mocked(readMemoDays).mockResolvedValue({ ok: true, days: [], firstCreatedAt: null });
    render(<MemoDatePicker userId={userId} onSelect={vi.fn()} onClose={vi.fn()} />);
    expect(await screen.findByText("还没有随记，记下第一条后即可按日期回看。")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /2026年11月\d+日/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "上一月" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "下一月" })).toBeDisabled();
  });

  it("returns an old selected month to the earliest remaining memo month", async () => {
    render(<MemoDatePicker userId={userId} value="2026-09-01" onSelect={vi.fn()} onClose={vi.fn()} />);
    expect(await screen.findByRole("button", { name: "2026年11月27日，待办 0 / 总数 0" })).toBeEnabled();
    expect(screen.getByRole("heading", { name: "2026年11月" })).toBeInTheDocument();
    expect(readMemoDays).toHaveBeenCalledTimes(2);
  });

  it("opens a future selection in the current month and never exposes future dates", async () => {
    render(<MemoDatePicker userId={userId} value="2027-01-15" onSelect={vi.fn()} onClose={vi.fn()} />);
    await screen.findByRole("button", { name: "2026年11月29日，待办 2 / 总数 25" });
    expect(screen.getByRole("heading", { name: "2026年11月" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /2026年11月30日/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "下一月" })).toBeDisabled();
  });

  it("does not flash dates or zero statistics before the first boundary is loaded", async () => {
    vi.mocked(readMemoDays).mockReturnValue(new Promise(() => {}));
    render(<MemoDatePicker userId={userId} onSelect={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText("正在读取记录数…")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /2026年11月\d+日/ })).not.toBeInTheDocument();
    expect(screen.queryByText("本月 0 / 0")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "上一月" })).toBeDisabled();
  });

  it("shows a retry on failure and handles Escape through the shared dialog layer", async () => {
    const onClose = vi.fn();
    vi.mocked(readMemoDays).mockResolvedValueOnce({ ok: false, message: "请稍后重试" });
    const user = userEvent.setup();
    render(<MemoDatePicker userId={userId} value="2026-11-29" onSelect={vi.fn()} onClose={onClose} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("请稍后重试");
    await user.click(screen.getByRole("button", { name: "重试" }));
    expect(await screen.findByRole("button", { name: "2026年11月29日，待办 2 / 总数 25" })).toBeEnabled();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
