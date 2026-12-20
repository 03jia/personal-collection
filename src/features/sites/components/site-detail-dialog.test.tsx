import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Bookmark } from "@/server/db/bookmarks";
import { SiteDetailDialog } from "./site-detail-dialog";

const mocks = vi.hoisted(() => ({
  copyText: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@/lib/clipboard", () => ({
  copyText: mocks.copyText,
}));

vi.mock("sonner", () => ({
  toast: {
    success: mocks.toastSuccess,
    error: mocks.toastError,
  },
}));

function bookmark(overrides: Partial<Bookmark> = {}): Bookmark {
  return {
    id: "b1",
    kind: "site",
    externalId: null,
    folderId: "f1",
    url: "https://figma.com/design/abc",
    title: "Figma 设计系统指南",
    summary: "一份完整的界面设计与协作规范文档。",
    note: "重点看组件 token 和响应式断点部分。",
    tags: ["设计", "工具"],
    siteName: "Figma",
    faviconUrl: "https://figma.com/favicon.ico",
    coverUrl: "https://figma.com/cover.png",
    meta: {},
    createdAt: "2026-12-02T17:30:00.000Z",
    updatedAt: "2026-12-02T17:30:00.000Z",
    ...overrides,
  };
}

describe("SiteDetailDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders metadata, cover photo (hiding on error), full URL, summary, note, and tags", () => {
    const onTag = vi.fn();
    render(
      <SiteDetailDialog
        item={bookmark()}
        folderName="设计资料"
        onClose={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onTag={onTag}
      />,
    );

    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeInTheDocument();
    expect(dialog.querySelector(".modal-panel--structured")).not.toBeNull();
    expect(dialog.querySelector(".modal-header")).not.toBeNull();
    expect(dialog.querySelector(".modal-body")).not.toBeNull();
    expect(dialog.querySelector(".modal-footer")).not.toBeNull();
    expect(screen.getByRole("heading", { name: "Figma 设计系统指南" })).toBeInTheDocument();
    expect(screen.getByText("figma.com")).toBeInTheDocument();
    expect(screen.getByText("设计资料")).toBeInTheDocument();
    expect(screen.getByText("收藏于 2026.12.03")).toBeInTheDocument();
    expect(screen.getByText("一份完整的界面设计与协作规范文档。")).toBeInTheDocument();
    expect(screen.getByText("重点看组件 token 和响应式断点部分。")).toBeInTheDocument();

    const visitLink = screen.getByRole("link", { name: "访问网站" });
    expect(visitLink).toHaveAttribute("href", "https://figma.com/design/abc");

    const coverImg = dialog.querySelector(".site-detail-cover img");
    expect(coverImg).toHaveAttribute("src", "https://figma.com/cover.png");
    fireEvent.error(coverImg!);
    expect(dialog.querySelector(".site-detail-cover")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "#设计" }));
    expect(onTag).toHaveBeenCalledWith("设计");
  });

  it("copies link with feedback and triggers edit/delete callbacks", async () => {
    const onEdit = vi.fn();
    const onDelete = vi.fn();
    mocks.copyText.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

    render(
      <SiteDetailDialog
        item={bookmark({ coverUrl: null })}
        onClose={vi.fn()}
        onEdit={onEdit}
        onDelete={onDelete}
        onTag={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "复制链接" }));
    await waitFor(() => {
      expect(mocks.copyText).toHaveBeenCalledWith("https://figma.com/design/abc");
      expect(mocks.toastSuccess).toHaveBeenCalledWith("已复制链接");
    });

    fireEvent.click(screen.getByRole("button", { name: "复制链接" }));
    await waitFor(() => {
      expect(mocks.toastError).toHaveBeenCalledWith("复制失败，请手动复制链接");
    });

    fireEvent.click(screen.getByRole("button", { name: "编辑" }));
    expect(onEdit).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "删除" }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });
});
