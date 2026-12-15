import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PwaProvider } from "./pwa-provider";
import { PwaInstallSection } from "./pwa-install-section";
import { Modal } from "@/components/modal";

const register = vi.fn();
let standalone = false;
let modeChange: (() => void) | undefined;

function mount() {
  return render(<PwaProvider><PwaInstallSection /></PwaProvider>);
}

function offerInstall(outcome = "dismissed") {
  const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
    prompt: vi.fn().mockResolvedValue(undefined),
    userChoice: Promise.resolve({ outcome, platform: "web" }),
  });
  act(() => { window.dispatchEvent(event); });
  return event;
}

describe("PwaProvider and installation", () => {
  beforeEach(() => {
    standalone = false;
    modeChange = undefined;
    register.mockReset().mockResolvedValue({});
    vi.stubEnv("NODE_ENV", "test");
    vi.stubGlobal("matchMedia", vi.fn(() => ({
      matches: standalone,
      addEventListener: vi.fn((_type, listener) => { modeChange = listener; }),
      removeEventListener: vi.fn(),
    })));
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { register } });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, "serviceWorker");
    Reflect.deleteProperty(navigator, "standalone");
  });

  it.each([false, true])("limits zoom only in iOS standalone mode (%s) and restores the viewport", async (ios) => {
    Object.defineProperty(navigator, "standalone", { configurable: true, value: ios });
    const viewport = document.createElement("meta");
    viewport.name = "viewport";
    const original = "width=device-width, initial-scale=1, viewport-fit=cover";
    viewport.content = original;
    document.head.append(viewport);
    const pinch = () => document.dispatchEvent(new Event("gesturestart", { cancelable: true }));
    const { unmount } = mount();
    try {
      expect(viewport.content).toBe(ios ? original + ", maximum-scale=1, user-scalable=no" : original);
      expect(document.documentElement.hasAttribute("data-standalone")).toBe(ios);
      await act(async () => { viewport.content = original; });
      expect(viewport.content).toBe(ios ? original + ", maximum-scale=1, user-scalable=no" : original);
      expect(pinch()).toBe(!ios);
      expect(document.dispatchEvent(new Event("touchmove", { cancelable: true }))).toBe(true);
    } finally {
      unmount();
      expect(viewport.content).toBe(original);
      viewport.remove();
    }
    expect(document.documentElement.hasAttribute("data-standalone")).toBe(false);
    expect(pinch()).toBe(true);
  });

  it("registers only in production with fresh worker checks", async () => {
    vi.stubEnv("NODE_ENV", "production");
    mount();
    await waitFor(() => expect(register).toHaveBeenCalledWith("/sw.js", {
      scope: "/", updateViaCache: "none",
    }));
  });

  it("does not register during development", () => {
    vi.stubEnv("NODE_ENV", "development");
    mount();
    expect(register).not.toHaveBeenCalled();
  });

  it("keeps the app usable without Service Worker support", () => {
    vi.stubEnv("NODE_ENV", "production");
    Reflect.deleteProperty(navigator, "serviceWorker");
    mount();
    expect(screen.getByText("查看安装方法")).toBeInTheDocument();
  });

  it("handles registration rejection without breaking the page", async () => {
    vi.stubEnv("NODE_ENV", "production");
    register.mockRejectedValue(new Error("not permitted"));
    mount();
    await waitFor(() => expect(register).toHaveBeenCalledTimes(1));
    expect(screen.getByText("查看安装方法")).toBeInTheDocument();
  });

  it("gives browser menu instructions when no install event is available", async () => {
    const user = userEvent.setup();
    mount();
    expect(screen.queryByRole("button", { name: "安装应用" })).not.toBeInTheDocument();
    await user.click(screen.getByText("查看安装方法"));
    expect(screen.getByText(/iPhone.*iPad/)).toBeVisible();
    expect(screen.getByText(/^Chrome.*Edge/)).toBeVisible();
    expect(screen.getByText(/Mac.*Safari/)).toBeVisible();
  });

  it("captures an early offer, prompts only on click, and consumes a dismissed offer", async () => {
    const user = userEvent.setup();
    mount();
    const event = offerInstall();
    expect(event.defaultPrevented).toBe(true);
    expect(event.prompt).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "安装应用" }));
    expect(event.prompt).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toHaveTextContent("未安装");
    expect(screen.queryByRole("button", { name: "安装应用" })).not.toBeInTheDocument();
  });

  it("prevents duplicate prompts and reports an accepted offer", async () => {
    mount();
    const event = offerInstall("accepted");
    let release!: () => void;
    event.prompt.mockImplementation(() => new Promise<void>((resolve) => { release = resolve; }));
    const button = screen.getByRole("button", { name: "安装应用" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(event.prompt).toHaveBeenCalledTimes(1);
    await act(async () => { release(); });
    expect(screen.getByRole("status")).toHaveTextContent("浏览器提示");
  });

  it("provides a recovery message if prompting fails", async () => {
    const user = userEvent.setup();
    mount();
    const event = offerInstall();
    event.prompt.mockRejectedValue(new Error("blocked"));
    await user.click(screen.getByRole("button", { name: "安装应用" }));
    expect(screen.getByRole("status")).toHaveTextContent("浏览器菜单");
  });

  it.each(["display-mode", "ios", "appinstalled", "mode-change"])("hides offers after installation: %s", (way) => {
    if (way === "display-mode") standalone = true;
    if (way === "ios") Object.defineProperty(navigator, "standalone", { configurable: true, value: true });
    mount();
    if (way === "appinstalled") act(() => { window.dispatchEvent(new Event("appinstalled")); });
    if (way === "mode-change") {
      standalone = true;
      act(() => { modeChange?.(); });
    }
    offerInstall();
    expect(screen.getByText(/应用已安装/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "安装应用" })).not.toBeInTheDocument();
    expect(screen.queryByText("查看安装方法")).not.toBeInTheDocument();
  });

  it("keeps the offer while the settings section is closed and removes global listeners on unmount", () => {
    const { rerender, unmount } = render(<PwaProvider><div>页面</div></PwaProvider>);
    offerInstall();
    rerender(<PwaProvider><PwaInstallSection /></PwaProvider>);
    expect(screen.getByRole("button", { name: "安装应用" })).toBeInTheDocument();
    const event = new Event("beforeinstallprompt", { cancelable: true });
    unmount();
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it("keeps the native installation instructions reachable inside the existing modal focus boundary", async () => {
    const user = userEvent.setup();
    render(
      <PwaProvider>
        <Modal labelledBy="install-test-title">
          <h2 id="install-test-title">安装设置</h2>
          <button type="button">关闭</button>
          <PwaInstallSection />
        </Modal>
      </PwaProvider>,
    );
    await screen.findByRole("button", { name: "关闭" });
    offerInstall();
    const button = await screen.findByRole("button", { name: "安装应用" });
    button.focus();
    await user.tab();
    expect(screen.getByText("查看安装方法")).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "关闭" })).toHaveFocus();
  });
});
