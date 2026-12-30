// @vitest-environment node
import { readFileSync, readdirSync } from "node:fs";
import { expect, it } from "vitest";

it("keeps each SQL migration, journal entry and Drizzle snapshot in the same chain", () => {
  const read = (file: string) => JSON.parse(readFileSync("drizzle/meta/" + file, "utf8"));
  const entries: { idx: number; tag: string }[] = read("_journal.json").entries;
  expect(readdirSync("drizzle").filter(name => name.endsWith(".sql")).sort())
    .toEqual(entries.map(entry => entry.tag + ".sql"));

  let previous = "00000000-0000-0000-0000-000000000000";
  for (const [index, entry] of entries.entries()) {
    const prefix = String(index).padStart(4, "0");
    expect(entry.idx).toBe(index);
    expect(entry.tag.startsWith(prefix + "_")).toBe(true);
    const snapshot = read(prefix + "_snapshot.json");
    expect(snapshot.prevId).toBe(previous);
    expect(snapshot.id).toBeTruthy();
    previous = snapshot.id;
  }
});
