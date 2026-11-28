import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Memo } from "@/server/db/memos";
import { createMemoAction, listMemosAction, updateMemoAction } from "../actions";
import { MemosView } from "./memos-view";

vi.mock("../actions", () => ({
  createMemoAction: vi.fn(),
  updateMemoAction: vi.fn(),
  setMemoStatusAction: vi.fn(),
  deleteMemoAction: vi.fn(),
  listMemosAction: vi.fn(),
}));

const memo: Memo = {
  id: "22222222-2222-4222-8222-222222222222",
  userId: "11111111-1111-4111-8111-111111111111",
  body: "周一交水费",
  sourceUrl: null,
  tags: ["待办", "临时信息"],
  status: "inbox",
  doneAt: null,
  createdAt: "2026-11-28T01:00:00.000Z",
  updatedAt: "2026-11-28T01:00:00.000Z",
};

describe("MemosView tags", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listMemosAction).mockResolvedValue({ ok: true, items: [memo], total: 1 });
  });

  it("keeps a newly created tag available as a suggestion after clearing the capture", async () => {
    const user = userEvent.setup();
    vi.mocked(createMemoAction).mockResolvedValue({
      ok: true,
      memo: { ...memo, tags: ["临时信息"] },
    });
    render(
      <MemosView initialItems={[]} initialInboxTotal={0} initialDoneTotal={0} initialTags={[]} />,
    );

    await user.click(screen.getByRole("button", { name: "+ 标签" }));
    await user.type(screen.getByRole("textbox", { name: "添加随记标签" }), "临时信息{Enter}");
    await user.type(screen.getByRole("textbox", { name: "快速记录随记" }), "周一交水费{Enter}");

    expect(await screen.findByRole("button", { name: "+ 临时信息" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "快速记录随记" })).toHaveValue("");
  });

  it("uses the shared picker to edit tags and sends the changed list to the action", async () => {
    const user = userEvent.setup();
    vi.mocked(updateMemoAction).mockResolvedValue({
      ok: true,
      memo: { ...memo, tags: ["临时信息", "阅读"] },
    });
    render(
      <MemosView
        initialItems={[memo]}
        initialInboxTotal={1}
        initialDoneTotal={0}
        initialTags={[{ name: "待办", count: 1 }, { name: "阅读", count: 1 }]}
      />,
    );

    await user.click(screen.getByRole("button", { name: "编辑" }));
    const dialog = within(await screen.findByRole("dialog", { name: "编辑随记" }));
    await user.click(dialog.getByRole("button", { name: "移除标签 待办" }));
    await user.click(dialog.getByRole("button", { name: "+ 标签" }));
    await user.click(dialog.getByRole("button", { name: "+ 阅读" }));
    await user.click(dialog.getByRole("button", { name: "保存" }));

    expect(updateMemoAction).toHaveBeenCalledWith(memo.id, {
      body: memo.body,
      sourceUrl: null,
      tags: ["临时信息", "阅读"],
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByText("阅读", { exact: true })).toBeInTheDocument();
  });
});
