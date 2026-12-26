import { expect, it } from "vitest";
import { keywordMatcher } from "./keyword-matcher";

it.each([
  ["设计", "界面设计", true], ["A_b", "a😃B", true], ["a%b", "A\nB", true],
  ["a\\%b", "a%b", true], ["a\\%b", "axb", false], ["[x]", "xx", false],
  ["%a%a", "a", false], ["100%", "100 分", true], ["a\\_", "A_", true],
] as const)("matches %s against %s", (q, value, expected) => {
  expect(keywordMatcher(q)(value)).toBe(expected);
  expect(keywordMatcher(q)(null)).toBe(false);
});
