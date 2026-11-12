import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { BookmarkletDialog } from "./bookmarklet-dialog";

describe("BookmarkletDialog", () => {
  it("generates a bookmarklet that opens the save page", async () => {
    render(<BookmarkletDialog onClose={vi.fn()} />);

    const code = await screen.findByText(/javascript:/);
    expect(code.textContent).toContain("/save?url=");
    expect(code.textContent).toContain("encodeURIComponent(location.href)");
  });

  it("copies the generated code", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText");
    render(<BookmarkletDialog onClose={vi.fn()} />);

    const code = await screen.findByText(/javascript:/);
    await user.click(screen.getByRole("button", { name: "复制代码" }));

    expect(writeText).toHaveBeenCalledWith(code.textContent);
    expect(await screen.findByRole("button", { name: "已复制" })).toBeInTheDocument();
  });
});
