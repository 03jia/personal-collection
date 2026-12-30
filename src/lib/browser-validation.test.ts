import { expect, it } from "vitest";
import { z } from "zod";
import { skillMetaSchema } from "./skill-meta";

it("uses the CSP-compatible parser for schemas loaded by the browser", () => {
  expect(z.config().jitless).toBe(true);
  expect(skillMetaSchema.safeParse({}).success).toBe(false);
  expect(skillMetaSchema.safeParse({
    source: "owner/repo",
    skillId: "sample",
    detailUrl: "https://www.skills.sh/owner/repo/sample",
    snapshotAt: "2026-12-30T00:00:00.000Z",
  }).success).toBe(true);
});
