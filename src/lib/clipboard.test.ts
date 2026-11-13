import { afterEach, describe, expect, it, vi } from "vitest";
import { copyText } from "./clipboard";

function stubClipboard(writeText: () => Promise<void>) {
  vi.stubGlobal("navigator", { clipboard: { writeText } });
}

function stubExecCommand(ok: boolean) {
  const execCommand = vi.fn(() => ok);
  Object.defineProperty(document, "execCommand", { configurable: true, value: execCommand });
  return execCommand;
}

describe("copyText", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(document, "execCommand");
  });

  it("writes through the Clipboard API when it is available", async () => {
    const writeText = vi.fn(async () => {});
    stubClipboard(writeText);

    await expect(copyText("npx skills add x")).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith("npx skills add x");
  });

  it("falls back to a temporary textarea when the Clipboard API rejects", async () => {
    stubClipboard(async () => {
      throw new Error("not allowed");
    });
    const execCommand = stubExecCommand(true);

    await expect(copyText("npx skills add x")).resolves.toBe(true);
    expect(execCommand).toHaveBeenCalledWith("copy");
    expect(document.querySelector("textarea")).toBeNull();
  });

  it("reports failure when the fallback is refused too", async () => {
    stubClipboard(async () => {
      throw new Error("not allowed");
    });
    stubExecCommand(false);

    await expect(copyText("npx skills add x")).resolves.toBe(false);
  });
});
