import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CommandSearch } from "./command-search";

function Harness({
  initialValue = "",
  appliedValue = "",
  total = 0,
  onSearch,
}: {
  initialValue?: string;
  appliedValue?: string;
  total?: number;
  onSearch: (value: string) => void;
}) {
  const [value, setValue] = useState(initialValue);
  return (
    <CommandSearch
      value={value}
      appliedValue={appliedValue}
      total={total}
      onChange={setValue}
      onSearch={() => onSearch(value)}
      placeholder="搜索测试"
      ariaLabel="搜索测试"
    />
  );
}

describe("CommandSearch", () => {
  it("does not search while typing", async () => {
    const user = userEvent.setup();
    const onSearch = vi.fn();
    render(<Harness onSearch={onSearch} />);

    await user.type(screen.getByRole("textbox", { name: "搜索测试" }), "react");

    expect(onSearch).not.toHaveBeenCalled();
    expect(screen.getByText("回车搜索")).toBeInTheDocument();
  });

  it("searches on Enter", async () => {
    const user = userEvent.setup();
    const onSearch = vi.fn();
    render(<Harness onSearch={onSearch} />);

    await user.type(screen.getByRole("textbox", { name: "搜索测试" }), "react{Enter}");

    expect(onSearch).toHaveBeenCalledTimes(1);
    expect(onSearch).toHaveBeenCalledWith("react");
  });

  it("searches when the in-field magnifier is clicked", async () => {
    const user = userEvent.setup();
    const onSearch = vi.fn();
    render(<Harness onSearch={onSearch} />);

    await user.type(screen.getByRole("textbox", { name: "搜索测试" }), "react");
    await user.click(screen.getByRole("button", { name: "搜索" }));

    expect(onSearch).toHaveBeenCalledWith("react");
  });

  it("shows the result count only for the submitted keyword", () => {
    render(<Harness initialValue="react" appliedValue="react" total={12} onSearch={vi.fn()} />);

    expect(screen.getByText("12 条结果")).toBeInTheDocument();
  });
});
