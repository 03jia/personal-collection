import { describe, expect, it } from "vitest";
import { hostnameIsPrivate, isHttpUrl, isLocalAvatarUrl, normalizeUrl, safeAvatarUrl } from "./validation";

describe("normalizeUrl", () => {
  it("rejects non-web protocols and embedded credentials", () => {
    expect(normalizeUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(normalizeUrl("file:///etc/passwd")).toBeNull();
    expect(normalizeUrl("https://user:password@example.com/path")).toBe("https://example.com/path");
  });
});

describe("isHttpUrl", () => {
  it("only accepts http and https URLs", () => {
    expect(isHttpUrl("https://example.com/a.png")).toBe(true);
    expect(isHttpUrl("http://example.com/a.png")).toBe(true);
    for (const value of [
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "file:///etc/passwd",
      "ftp://example.com",
      "not-a-url",
    ]) {
      expect(isHttpUrl(value)).toBe(false);
    }
  });
});

describe("hostnameIsPrivate", () => {
  it("rejects loopback, private, link-local and reserved IPv4 addresses", () => {
    for (const value of [
      "0.0.0.0",
      "127.0.0.1",
      "127.1",
      "2130706433",
      "0x7f000001",
      "0177.0.0.1",
      "10.1.2.3",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.1.1",
      "169.254.169.254",
      "100.64.0.1",
      "192.0.0.1",
      "192.0.2.1",
      "198.18.0.1",
      "224.0.0.1",
      "255.255.255.255",
    ]) {
      expect(hostnameIsPrivate(value), value).toBe(true);
    }
  });

  it("rejects IPv6 loopback, ULA, link-local and IPv4-mapped private addresses", () => {
    for (const value of [
      "::1",
      "::",
      "fc00::1",
      "fd12:3456::1",
      "fe80::1",
      "febf::1",
      "::ffff:127.0.0.1",
      "::ffff:7f00:1",
      "::ffff:169.254.169.254",
      "::ffff:a9fe:a9fe",
    ]) {
      expect(hostnameIsPrivate(value), value).toBe(true);
    }
  });

  it("allows public addresses and localhost suffixes only when private", () => {
    expect(hostnameIsPrivate("93.184.216.34")).toBe(false);
    expect(hostnameIsPrivate("2606:2800:220:1:248:1893:25c8:1946")).toBe(false);
    expect(hostnameIsPrivate("example.localhost")).toBe(true);
    expect(hostnameIsPrivate("example.internal")).toBe(true);
  });
});

describe("safeAvatarUrl", () => {
  it("accepts http(s) URLs and versioned local /api/avatar paths while rejecting arbitrary relative paths", () => {
    expect(isLocalAvatarUrl("/api/avatar?v=0123456789ab")).toBe(true);
    expect(isLocalAvatarUrl("/api/avatar?v=deadbeef")).toBe(true);
    expect(safeAvatarUrl("/api/avatar?v=0123456789ab")).toBe("/api/avatar?v=0123456789ab");
    expect(safeAvatarUrl("https://example.com/a.png")).toBe("https://example.com/a.png");

    for (const invalid of [
      null,
      undefined,
      "",
      "/api/avatar",
      "/api/avatar?v=short",
      "/api/avatar?v=0123456789abcdef0",
      "/api/avatar?v=ABCDEF123456",
      "/api/export",
      "//evil.example/a.png",
      "javascript:alert(1)",
      "data:image/png;base64,abc",
    ]) {
      expect(safeAvatarUrl(invalid), String(invalid)).toBeNull();
    }
  });
});
