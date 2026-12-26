import { useState, type ComponentType } from "react";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { lazyDialog } from "./lazy-dialog";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

type DialogProps = { label: string; onClose: () => void };

function Dialog({ label }: DialogProps) {
  return <div role="dialog" aria-label={label} />;
}

function Host({ Lazy }: { Lazy: ComponentType<DialogProps> }) {
  const [open, setOpen] = useState(false);
  return (
    <main>
      <button type="button" onClick={() => setOpen(true)}>
        打开
      </button>
      {open && <Lazy label="设置" onClose={() => setOpen(false)} />}
    </main>
  );
}

let idle: Array<() => void> = [];

beforeEach(() => {
  idle = [];
  vi.stubGlobal("requestIdleCallback", (run: () => void) => {
    idle.push(run);
    return idle.length;
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(toast.error).mockClear();
});

describe("lazyDialog", () => {
  it("loads on first open and keeps the host rendered while the chunk is pending", async () => {
    let resolve!: (component: typeof Dialog) => void;
    let loads = 0;
    const Lazy = lazyDialog<DialogProps>(() => {
      loads += 1;
      return new Promise<typeof Dialog>((done) => {
        resolve = done;
      });
    });

    const user = userEvent.setup();
    render(<Host Lazy={Lazy} />);
    expect(loads).toBe(0);
    expect(idle).toHaveLength(0);

    await user.click(screen.getByRole("button", { name: "打开" }));
    expect(loads).toBe(1);
    expect(screen.getByRole("button", { name: "打开" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("正在加载");

    await act(async () => resolve(Dialog));
    expect(await screen.findByRole("dialog", { name: "设置" })).toBeInTheDocument();
    expect(loads).toBe(1);
  });

  it("preloads when the browser is idle so the first open renders synchronously", async () => {
    let loads = 0;
    const Lazy = lazyDialog<DialogProps>(async () => {
      loads += 1;
      return Dialog;
    }, { preloadOnIdle: true });
    expect(idle).toHaveLength(1);
    expect(loads).toBe(0);

    await act(async () => idle[0]());
    expect(loads).toBe(1);

    const user = userEvent.setup();
    render(<Host Lazy={Lazy} />);
    await user.click(screen.getByRole("button", { name: "打开" }));
    expect(screen.getByRole("dialog", { name: "设置" })).toBeInTheDocument();
    expect(loads).toBe(1);
  });

  it("shows a toast and closes when the chunk fails, then retries on the next open", async () => {
    let loads = 0;
    const Lazy = lazyDialog<DialogProps>(() => {
      loads += 1;
      return loads === 1 ? Promise.reject(new Error("ChunkLoadError")) : Promise.resolve(Dialog);
    });

    const user = userEvent.setup();
    render(<Host Lazy={Lazy} />);
    await user.click(screen.getByRole("button", { name: "打开" }));
    await vi.waitFor(() => expect(toast.error).toHaveBeenCalledWith("加载失败，请检查网络后重试"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "打开" }));
    expect(await screen.findByRole("dialog", { name: "设置" })).toBeInTheDocument();
    expect(loads).toBe(2);
    expect(toast.error).toHaveBeenCalledTimes(1);
  });

  it("swallows an idle preload failure and loads again on open", async () => {
    let loads = 0;
    const Lazy = lazyDialog<DialogProps>(() => {
      loads += 1;
      return loads === 1 ? Promise.reject(new Error("offline")) : Promise.resolve(Dialog);
    }, { preloadOnIdle: true });
    await act(async () => idle[0]());
    expect(loads).toBe(1);

    const user = userEvent.setup();
    render(<Host Lazy={Lazy} />);
    await user.click(screen.getByRole("button", { name: "打开" }));
    expect(await screen.findByRole("dialog", { name: "设置" })).toBeInTheDocument();
    expect(loads).toBe(2);
    expect(toast.error).not.toHaveBeenCalled();
  });
});
