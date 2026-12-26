import { expect, it, vi } from "vitest";
import { createPageCache } from "./page-cache";
import { refreshPagesInOrder } from "./refresh-pages";

it("bounds deep pagination, discounts replacements and retains the active query", () => {
  const cache = createPageCache<number>(20);
  const rows = { items: Array.from({length: 2000}, (_, i) => i), pages: 100, total: 2000 };
  for (let i = 0; i < 5000; i++) cache.set(String(i), rows);
  cache.set("4999", rows);
  expect(cache.get("4997")).toBeUndefined();
  expect(cache.get("4998")).toBeDefined();
  cache.set("large", { ...rows, items: Array(5000).fill(1) });
  expect(cache.get("4999")).toBeUndefined();
  expect(cache.get("large")?.items).toHaveLength(5000);
});

it("coalesces 10000 concurrent reads and releases failed requests for retries", async () => {
  const cache = createPageCache<number>(15);
  const read = vi.fn(async () => { throw Error("offline"); });
  const results = await Promise.allSettled(Array.from({ length: 10000 }, () => cache.request("k", 1, read)));
  expect(results.every(result => result.status === "rejected")).toBe(true);
  expect(read).toHaveBeenCalledTimes(1);
  await expect(cache.request("k", 1, async () => 2)).resolves.toMatchObject({ result: 2 });
});

it("limits concurrency, preserves order and stops scheduling obsolete ranges", async () => {
  let running = 0;
  let peak = 0;
  const rows = await refreshPagesInOrder(5000, async index => {
    peak = Math.max(peak, ++running);
    await Promise.resolve();
    if (index % 2) await Promise.resolve();
    running--;
    return index;
  }, () => true);
  expect(rows).toEqual(Array.from({ length: 5000 }, (_, i) => i));
  expect(peak).toBe(3);
  let current = true;
  const work = vi.fn(async () => { await Promise.resolve(); current = false; });
  await refreshPagesInOrder(5000, work, () => current);
  expect(work).toHaveBeenCalledTimes(3);
});
