import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TopbarSearch } from "./topbar-search";

function Harness({
  initialValue = "",
  appliedValue = "",
  total = 0,
  live = false,
  onSearch,
}: {
  initialValue?: string;
  appliedValue?: string;
  total?: number;
  live?: boolean;
  onSearch: (value: string) => void;
}) {
  const [value, setValue] = useState(initialValue);
  return (
    <TopbarSearch
      value={value}
      appliedValue={appliedValue}
      total={total}
      live={live}
      onChange={setValue}
      onSearch={() => onSearch(value)}
      placeholder="搜索测试"
      ariaLabel="搜索测试"
    />
  );
}

const box = () => screen.getByRole("searchbox", { name: "搜索测试" });

describe("TopbarSearch", () => {
  it("renders a single search landmark", () => {
    render(<Harness onSearch={vi.fn()} />);
    expect(screen.getAllByRole("search")).toHaveLength(1);
  });

  it("does not search while typing", async () => {
    const user = userEvent.setup();
    const onSearch = vi.fn();
    render(<Harness onSearch={onSearch} />);
    await user.type(box(), "react");
    expect(onSearch).not.toHaveBeenCalled();
    expect(screen.getByText("回车搜索")).toBeInTheDocument();
  });

  it("searches on Enter", async () => {
    const user = userEvent.setup();
    const onSearch = vi.fn();
    render(<Harness onSearch={onSearch} />);
    await user.type(box(), "react{Enter}");
    expect(onSearch).toHaveBeenCalledTimes(1);
    expect(onSearch).toHaveBeenCalledWith("react");
  });

  it("searches when the in-field magnifier is clicked", async () => {
    const user = userEvent.setup();
    const onSearch = vi.fn();
    render(<Harness onSearch={onSearch} />);
    await user.type(box(), "react");
    await user.click(screen.getByRole("button", { name: "搜索" }));
    expect(onSearch).toHaveBeenCalledWith("react");
  });

  it("shows the result count only for the submitted keyword", () => {
    render(<Harness initialValue="react" appliedValue="react" total={12} onSearch={vi.fn()} />);
    expect(screen.getByText("12 条结果")).toBeInTheDocument();
  });

  it("focuses and selects the field with /", async () => {
    const user = userEvent.setup();
    render(<Harness initialValue="abc" onSearch={vi.fn()} />);
    await user.keyboard("/");
    expect(box()).toHaveFocus();
    expect(box()).toHaveValue("abc");
    expect((box() as HTMLInputElement).selectionStart).toBe(0);
    expect((box() as HTMLInputElement).selectionEnd).toBe(3);
  });

  it("clears and blurs on Escape", async () => {
    const user = userEvent.setup();
    render(<Harness onSearch={vi.fn()} />);
    await user.type(box(), "abc{Escape}");
    expect(box()).toHaveValue("");
    expect(box()).not.toHaveFocus();
  });

  it("focuses the field with Ctrl+K", async () => {
    const user = userEvent.setup();
    render(<Harness onSearch={vi.fn()} />);
    await user.keyboard("{Control>}k{/Control}");
    expect(box()).toHaveFocus();
  });

  it("does not ask for Enter in live mode", async () => {
    const user = userEvent.setup();
    render(<Harness live onSearch={vi.fn()} />);
    await user.type(box(), "水费");
    expect(screen.queryByText("回车搜索")).not.toBeInTheDocument();
  });
});
