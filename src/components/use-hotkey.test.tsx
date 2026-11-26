import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Modal } from "./modal";
import { useHotkey } from "./use-hotkey";

function Harness({ onFire }: { onFire: () => void }) {
  useHotkey("/", onFire);
  return (
    <div>
      <input aria-label="搜索" />
      <button type="button">普通按钮</button>
    </div>
  );
}

describe("useHotkey", () => {
  it("ignores the key while focus is inside an input", async () => {
    const onFire = vi.fn();
    const user = userEvent.setup();
    render(<Harness onFire={onFire} />);

    screen.getByRole("textbox", { name: "搜索" }).focus();
    await user.keyboard("/");

    expect(onFire).not.toHaveBeenCalled();
  });

  it("ignores the key while composing", () => {
    const onFire = vi.fn();
    render(<Harness onFire={onFire} />);

    fireEvent.keyDown(document.body, { key: "/", isComposing: true });

    expect(onFire).not.toHaveBeenCalled();
  });

  it("ignores the key while a modal is open", async () => {
    const onFire = vi.fn();
    render(
      <>
        <Harness onFire={onFire} />
        <Modal labelledBy="test-modal-title" onEscape={vi.fn()}>
          <h2 id="test-modal-title">测试弹窗</h2>
        </Modal>
      </>,
    );

    await screen.findByRole("dialog");
    fireEvent.keyDown(document.body, { key: "/" });

    expect(onFire).not.toHaveBeenCalled();
  });

  it("ignores the key when Ctrl is held", () => {
    const onFire = vi.fn();
    render(<Harness onFire={onFire} />);

    fireEvent.keyDown(document.body, { key: "/", ctrlKey: true });

    expect(onFire).not.toHaveBeenCalled();
  });

  it("fires when focus is not in an editable element", () => {
    const onFire = vi.fn();
    render(<Harness onFire={onFire} />);

    fireEvent.keyDown(document.body, { key: "/" });

    expect(onFire).toHaveBeenCalledTimes(1);
  });
});
