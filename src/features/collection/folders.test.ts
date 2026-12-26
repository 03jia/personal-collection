import { expect, it } from "vitest";
import { collectSubtreeIds, folderPathOf, folderRowsInTreeOrder } from "./folders";

it("terminates traversal of a cyclic parent chain", () => {
  const folders = [
    { id: "a", parentId: "b", name: "甲", count: 0 },
    { id: "b", parentId: "a", name: "乙", count: 0 },
  ];
  expect([...collectSubtreeIds(folders, "a")]).toEqual(["a", "b"]);
  expect(folderPathOf(folders, "b")).toEqual(folders);
});

it("walks a deep import in tree order without exhausting the call stack", () => {
  const folders = Array.from({ length: 12000 }, (_, i) => ({
    id: String(i), name: "x", count: 0, parentId: i ? String(i - 1) : null,
  }));
  const rows = folderRowsInTreeOrder(folders);
  expect(rows).toHaveLength(folders.length);
  expect(rows.at(-1)?.depth).toBe(11999);
  expect(rows[1].path).toBe("x / x");
});
