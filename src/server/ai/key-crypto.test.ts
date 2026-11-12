import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { AiKeyConfigError, apiKeyHint, decryptApiKey, encryptApiKey } from "./key-crypto";

const original = process.env.AI_KEY_SECRET;

beforeEach(() => {
  process.env.AI_KEY_SECRET = randomBytes(32).toString("base64");
});

afterEach(() => {
  process.env.AI_KEY_SECRET = original;
});

describe("key-crypto", () => {
  it("round-trips an api key", () => {
    const key = "sk-test-1234567890";
    const encrypted = encryptApiKey(key);

    expect(encrypted.startsWith("v1:")).toBe(true);
    expect(encrypted).not.toContain(key);
    expect(decryptApiKey(encrypted)).toBe(key);
  });

  it("rejects a tampered payload", () => {
    const encrypted = encryptApiKey("sk-test-1234567890");
    const parts = encrypted.split(":");
    parts[3] = Buffer.from("tampered").toString("base64");

    expect(() => decryptApiKey(parts.join(":"))).toThrow(AiKeyConfigError);
  });

  it("requires a 32-byte secret", () => {
    process.env.AI_KEY_SECRET = Buffer.alloc(8).toString("base64");

    expect(() => encryptApiKey("sk-test")).toThrow(AiKeyConfigError);
  });

  it("keeps only the last four characters as hint", () => {
    expect(apiKeyHint("sk-test-abcdef")).toBe("cdef");
  });
});
