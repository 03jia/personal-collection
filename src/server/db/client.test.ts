// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { getPool } from "./client";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("handles idle pool errors once without exposing query or connection details", async () => {
  vi.stubEnv("DATABASE_URL", "postgresql://localhost/test");
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const pool = getPool();
  expect(getPool()).toBe(pool);
  expect(pool.options.max).toBe(5);
  expect(() => pool.emit("error", new Error("private details"))).not.toThrow();
  expect(log).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(log.mock.calls)).not.toContain("private details");
  await pool.end();
});
