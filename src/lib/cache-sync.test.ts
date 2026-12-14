import { afterEach, expect, it, vi } from "vitest";
import { broadcastChange, subscribeChanges } from "./cache-sync";

afterEach(() => vi.unstubAllGlobals());

it("degrades without BroadcastChannel", () => {
  vi.stubGlobal("BroadcastChannel", undefined);
  const stop = subscribeChanges("a", "skill", vi.fn());
  broadcastChange("a", "skill");
  stop();
});

it("sends only owner and domain and receives matching invalidations until unsubscribe", () => {
  const send = vi.fn();
  const bus = new EventTarget();
  vi.stubGlobal("BroadcastChannel", class {
    constructor(name: string) {
      expect(name).toBe("pc-cache-sync");
      return Object.assign(bus, { postMessage: send });
    }
  });
  const refresh = vi.fn();
  const stop = subscribeChanges("a", "site", refresh);
  broadcastChange("a", "site");
  expect(send).toHaveBeenCalledExactlyOnceWith({ userId: "a", domain: "site" });
  const emit = (userId: string, domain: string) =>
    bus.dispatchEvent(new MessageEvent("message", { data: { userId, domain } }));
  emit("b", "site");
  emit("a", "skill");
  expect(refresh).not.toHaveBeenCalled();
  emit("a", "site");
  stop();
  emit("a", "site");
  expect(refresh).toHaveBeenCalledTimes(1);
});
