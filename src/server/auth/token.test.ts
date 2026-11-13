import { describe, expect, it } from "vitest";
import { createAuthToken, hashAuthToken } from "./token";

describe("auth tokens", () => {
  it("hashes a token deterministically to a sha256 hex string", () => {
    const hash = hashAuthToken("token-value");
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hashAuthToken("token-value")).toBe(hash);
    expect(hashAuthToken("other-value")).not.toBe(hash);
  });

  it("creates a url-safe token whose hash is what gets stored", () => {
    const { token, tokenHash } = createAuthToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(tokenHash).toBe(hashAuthToken(token));
    expect(createAuthToken().token).not.toBe(token);
  });
});
