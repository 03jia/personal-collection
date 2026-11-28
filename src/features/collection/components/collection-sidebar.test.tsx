import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { CollectionSidebar, type SidebarProps } from "./collection-sidebar";

vi.mock("next/link", () => ({
  default: (props: ComponentProps<"a">) => (
    <a href={props.href} aria-label={props["aria-label"]} title={props.title} onClick={(event) => {
      event.preventDefault();
      props.onClick?.(event);
    }}>{props.children}</a>
  ),
  useLinkStatus: () => ({ pending: false }),
}));
vi.mock("./folder-rail", () => ({ FolderRail: () => null }));
vi.mock("./logout-button", () => ({ LogoutButton: () => null }));
vi.mock("@/features/settings/components/settings-dialog", () => ({ SettingsDialog: () => null }));

const baseProps: SidebarProps = {
  kind: "site",
  email: "test@example.com",
  settings: { displayName: "测试账号", avatarUrl: null, aiPrompt: null, aiActiveAccountId: null, aiAccounts: [] },
  folders: [], tags: [], folder: null, tag: null,
  stats: { total: 0, thisWeek: 0 }, unfiledCount: 0,
  onCreate: vi.fn(), onFolder: vi.fn(), onTag: vi.fn(),
};

describe("CollectionSidebar memos", () => {
  it.each(["site", "skill"] as const)("shows an inbox link and positive count for %s", (kind) => {
    render(<CollectionSidebar {...baseProps} kind={kind} memosInbox={3} />);
    const link = screen.getByRole("link", { name: "随记" });
    expect(link).toHaveAttribute("href", "/memos");
    expect(within(link).getByText("3")).toBeInTheDocument();
  });

  it.each([0, undefined])("hides the count when it is %s", (memosInbox) => {
    render(<CollectionSidebar {...baseProps} memosInbox={memosInbox} />);
    expect(screen.getByRole("link", { name: "随记" })).toHaveTextContent(/^随记$/);
  });

  it("shows only the icon and title when collapsed", () => {
    render(<CollectionSidebar {...baseProps} memosInbox={3} collapsed />);
    const link = screen.getByRole("link", { name: "随记" });
    expect(link).toHaveAttribute("title", "随记");
    expect(link).toHaveTextContent("");
    expect(link.querySelector("svg")).toBeInTheDocument();
    expect(within(link).queryByText("3")).not.toBeInTheDocument();
  });

  it("closes the mobile navigation after following the link", async () => {
    const onNavigate = vi.fn();
    render(<CollectionSidebar {...baseProps} memosInbox={1} onNavigate={onNavigate} />);
    await userEvent.setup().click(screen.getByRole("link", { name: "随记" }));
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });
});
