import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  clearCollectionCache,
  getCollectionCache,
  setCollectionCache,
} from "@/features/collection/components/collection-cache";

const mocks = vi.hoisted(() => ({
  copyText: vi.fn(),
  saveSkillAction: vi.fn(),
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
vi.mock("@/features/settings/actions", () => ({ generateSiteIntroAction: vi.fn() }));
vi.mock("../actions", () => ({ saveSkillAction: mocks.saveSkillAction }));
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
    <SkillDrawer
      detail={detail}
      folders={[]}
      suggestions={[]}
      existing={null}
      onClose={vi.fn()}
    />,
  );
}

describe("SkillDrawer SKILL.md copy", () => {
  beforeEach(() => {
    clearCollectionCache();
    vi.clearAllMocks();
    mocks.copyText.mockResolvedValue(true);
    mocks.saveSkillAction.mockResolvedValue({ ok: true, id: "b1" });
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
      <SkillDrawer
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

  it("reloads through onSaved without a separate router refresh", async () => {
    mocks.refresh.mockClear();
    const onSaved = vi.fn();
    const user = userEvent.setup();
    render(
      <SkillDrawer
        detail={detail}
        folders={[]}
        suggestions={[]}
        existing={null}
        onClose={vi.fn()}
        onSaved={onSaved}
      />,
    );

    await user.click(screen.getByRole("button", { name: "保存到我的 Skills" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});
