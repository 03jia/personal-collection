import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hasOpenDialog, useDialogLayer } from "./dialog-layer";
import { Modal } from "./modal";

function TestLayer({
  onEscape,
  initialFocus,
  children,
}: {
  onEscape?: () => void;
  initialFocus?: React.RefObject<HTMLElement | null>;
  children: React.ReactNode;
}) {
  const titleId = useId();
  return (
    <Modal labelledBy={titleId} onEscape={onEscape} initialFocus={initialFocus}>
      <h2 id={titleId}>测试弹窗</h2>
      {children}
    </Modal>
  );
}

afterEach(() => {
  document.body.style.overflow = "";
  document.body.style.overscrollBehavior = "";
  document.body.style.paddingRight = "";
  document.documentElement.style.overflow = "";
  document.documentElement.style.overscrollBehavior = "";
});

describe("dialog layer", () => {
  it("moves focus and handles Escape as soon as the layer appears", () => {
    const onEscape = vi.fn(() => document.activeElement);
    function Layer() {
      const ref = useRef<HTMLDivElement>(null);
      useDialogLayer(ref, { onEscape });
      useLayoutEffect(() => {
        document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      }, []);
      return <div ref={ref} role="dialog"><input aria-label="搜索" /></div>;
    }

    render(<Layer />);
    expect(onEscape).toHaveBeenCalledOnce();
    expect(onEscape).toHaveReturnedWith(screen.getByRole("textbox"));
  });

  it("focuses [data-autofocus] first, otherwise the first focusable element", async () => {
    const { unmount } = render(
      <TestLayer onEscape={vi.fn()}>
        <button type="button">第一个</button>
        <button type="button" data-autofocus>
          取消
        </button>
      </TestLayer>,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "取消" })).toHaveFocus();
    });
    unmount();

    render(
      <TestLayer onEscape={vi.fn()}>
        <button type="button">第一个</button>
        <button type="button">第二个</button>
      </TestLayer>,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "第一个" })).toHaveFocus();
    });
  });

  it("prefers the initialFocus ref over data-autofocus", async () => {
    function Harness() {
      const inputRef = useRef<HTMLInputElement>(null);
      return (
        <TestLayer onEscape={vi.fn()} initialFocus={inputRef}>
          <button type="button" data-autofocus>
            取消
          </button>
          <input ref={inputRef} aria-label="搜索文件夹" />
        </TestLayer>
      );
    }

    render(<Harness />);

    await waitFor(() => {
      expect(screen.getByRole("textbox", { name: "搜索文件夹" })).toHaveFocus();
    });
  });

  it("wraps Tab from the last element to the first and Shift+Tab back", async () => {
    const user = userEvent.setup();
    render(
      <TestLayer onEscape={vi.fn()}>
        <button type="button">第一个</button>
        <button type="button">第二个</button>
      </TestLayer>,
    );

    const first = screen.getByRole("button", { name: "第一个" });
    const last = screen.getByRole("button", { name: "第二个" });
    await waitFor(() => expect(first).toHaveFocus());

    last.focus();
    await user.tab();
    expect(first).toHaveFocus();

    await user.tab({ shift: true });
    expect(last).toHaveFocus();
  });

  it("returns focus to the trigger after closing", async () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            打开弹窗
          </button>
          {open && (
            <TestLayer onEscape={() => setOpen(false)}>
              <button type="button" onClick={() => setOpen(false)}>
                关闭弹窗
              </button>
            </TestLayer>
          )}
        </>
      );
    }

    const user = userEvent.setup();
    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "打开弹窗" });

    await user.click(trigger);
    await screen.findByRole("dialog");
    await user.click(screen.getByRole("button", { name: "关闭弹窗" }));

    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("sends Escape only to the top layer, one layer at a time", async () => {
    const lowerEscape = vi.fn();
    const upperEscape = vi.fn();

    function Harness() {
      const [lower, setLower] = useState(true);
      const [upper, setUpper] = useState(false);
      return (
        <>
          {lower && (
            <TestLayer
              onEscape={() => {
                lowerEscape();
                setLower(false);
              }}
            >
              <button type="button" onClick={() => setUpper(true)}>
                打开上层
              </button>
            </TestLayer>
          )}
          {upper && (
            <TestLayer
              onEscape={() => {
                upperEscape();
                setUpper(false);
              }}
            >
              <button type="button">上层按钮</button>
            </TestLayer>
          )}
        </>
      );
    }

    const user = userEvent.setup();
    render(<Harness />);
    await user.click(await screen.findByRole("button", { name: "打开上层" }));
    expect(screen.getAllByRole("dialog")).toHaveLength(2);

    await user.keyboard("{Escape}");
    expect(upperEscape).toHaveBeenCalledTimes(1);
    expect(lowerEscape).not.toHaveBeenCalled();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);

    await user.keyboard("{Escape}");
    expect(lowerEscape).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("does nothing on Escape when the top layer has no onEscape", async () => {
    const lowerEscape = vi.fn();

    function Harness() {
      const [lower] = useState(true);
      const [upper, setUpper] = useState(false);
      return (
        <>
          {lower && (
            <TestLayer onEscape={lowerEscape}>
              <button type="button" onClick={() => setUpper(true)}>
                打开上层
              </button>
            </TestLayer>
          )}
          {upper && (
            <TestLayer onEscape={undefined}>
              <button type="button" onClick={() => setUpper(false)}>
                关闭上层
              </button>
            </TestLayer>
          )}
        </>
      );
    }

    const user = userEvent.setup();
    render(<Harness />);
    await user.click(await screen.findByRole("button", { name: "打开上层" }));

    await user.keyboard("{Escape}");
    expect(lowerEscape).not.toHaveBeenCalled();
    expect(screen.getAllByRole("dialog")).toHaveLength(2);

    await user.click(screen.getByRole("button", { name: "关闭上层" }));
    await user.keyboard("{Escape}");
    expect(lowerEscape).toHaveBeenCalledTimes(1);
  });

  it("ignores Escape while composing or when an input already handled it", async () => {
    const onEscape = vi.fn();
    const user = userEvent.setup();
    render(
      <TestLayer onEscape={onEscape}>
        <input
          aria-label="标题"
          onKeyDown={(event) => {
            if (event.key === "Escape") event.preventDefault();
          }}
        />
      </TestLayer>,
    );

    const input = screen.getByRole("textbox", { name: "标题" });
    await waitFor(() => expect(input).toHaveFocus());

    fireEvent.keyDown(input, { key: "Escape", isComposing: true });
    fireEvent.keyDown(input, { key: "Escape", keyCode: 229 });
    expect(onEscape).not.toHaveBeenCalled();

    await user.keyboard("{Escape}");
    expect(onEscape).not.toHaveBeenCalled();
  });

  it("locks body scroll until the last layer closes", async () => {
    function Harness() {
      const [lower, setLower] = useState(true);
      const [upper, setUpper] = useState(false);
      return (
        <>
          {lower && (
            <TestLayer onEscape={() => setLower(false)}>
              <button type="button" onClick={() => setUpper(true)}>
                打开上层
              </button>
            </TestLayer>
          )}
          {upper && (
            <TestLayer onEscape={() => setUpper(false)}>
              <button type="button">上层按钮</button>
            </TestLayer>
          )}
        </>
      );
    }

    const originalBody = document.body.style.overflow;
    const originalHtml = document.documentElement.style.overflow;
    const user = userEvent.setup();
    render(<Harness />);
    await waitFor(() => expect(document.body.style.overflow).toBe("hidden"));
    expect(document.documentElement.style.overflow).toBe("hidden");
    expect(document.documentElement.style.overscrollBehavior).toBe("none");
    expect(document.body.style.overscrollBehavior).toBe("none");
    expect(hasOpenDialog()).toBe(true);

    await user.click(await screen.findByRole("button", { name: "打开上层" }));
    expect(document.body.style.overflow).toBe("hidden");
    expect(document.documentElement.style.overflow).toBe("hidden");

    await user.keyboard("{Escape}");
    expect(document.body.style.overflow).toBe("hidden");
    expect(document.documentElement.style.overflow).toBe("hidden");

    await user.keyboard("{Escape}");
    await waitFor(() => expect(document.body.style.overflow).toBe(originalBody));
    expect(document.documentElement.style.overflow).toBe(originalHtml);
    expect(document.documentElement.style.overscrollBehavior).toBe("");
    expect(document.body.style.overscrollBehavior).toBe("");
    expect(hasOpenDialog()).toBe(false);
  });

  it("closes on direct backdrop click, ignores drag from panel, and respects dismissOnBackdrop={false}", async () => {
    const onEscape = vi.fn();
    const { rerender } = render(
      <Modal labelledBy="backdrop-test-title" onEscape={onEscape}>
        <div data-testid="panel">
          <h2 id="backdrop-test-title">遮罩测试</h2>
          <button type="button">内部按钮</button>
        </div>
      </Modal>,
    );

    const dialog = await screen.findByRole("dialog");
    const panel = screen.getByTestId("panel");

    // 面板内按下、拖到遮罩松手不触发关闭
    fireEvent.pointerDown(panel);
    fireEvent.click(dialog);
    expect(onEscape).not.toHaveBeenCalled();

    // 直接在遮罩上按下并点击触发关闭
    fireEvent.pointerDown(dialog);
    fireEvent.click(dialog);
    expect(onEscape).toHaveBeenCalledTimes(1);

    // dismissOnBackdrop={false} 时点击遮罩不关闭
    rerender(
      <Modal labelledBy="backdrop-test-title" dismissOnBackdrop={false} onEscape={onEscape}>
        <div data-testid="panel">
          <h2 id="backdrop-test-title">遮罩测试</h2>
          <button type="button">内部按钮</button>
        </div>
      </Modal>,
    );
    fireEvent.pointerDown(dialog);
    fireEvent.click(dialog);
    expect(onEscape).toHaveBeenCalledTimes(1);
  });
});
