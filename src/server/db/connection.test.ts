// @vitest-environment node
import { Client } from "pg";
import { afterEach, expect, it, vi } from "vitest";
import { databaseConnectionString } from "./connection.mjs";

afterEach(() => vi.unstubAllEnvs());

it.each(["", "?sslmode=disable", "?ssl=no-verify", "?sslmode=require&uselibpqcompat=true",
  "?sslmode=verify-ca", "?sslmode=verify-full", "?sslmode=verify-full&sslmode=no-verify",
  "?ssl=0&sslnegotiation=direct"])("verifies the remote endpoint in pg with %s", suffix => {
  const connectionString = databaseConnectionString("postgresql://pool.example.test:6543/library" + suffix);
  const client = new Client({ connectionString });
  expect(new URL(connectionString).searchParams.getAll("sslmode")).toEqual(["verify-full"]);
  expect(client.host).toBe("pool.example.test");
  expect(client.port).toBe(6543);
  expect(client.ssl).toBeTruthy();
  expect(client.ssl).not.toHaveProperty("rejectUnauthorized", false);
  expect(client.ssl).not.toHaveProperty("checkServerIdentity");
});

it("respects the effective pg host, including a socket or a host query overriding localhost", () => {
  const client = (raw: string) => new Client({ connectionString: databaseConnectionString(raw) });
  expect(client("postgres://localhost/db?host=remote.example.test&ssl=0").ssl).toBeTruthy();
  expect(client("postgres://localhost/db?host=localhost&host=remote.example.test").ssl).toBeTruthy();
  expect(client("postgres://127.0.0.1/db").ssl).toBe(false);
  expect(client("postgres://[::1]/db").ssl).toBe(false);
  expect(client("postgres://localhost/db?host=%2Ftmp%2Fqa").ssl).toBe(false);
  expect(client("postgres://localhost/db?sslmode=verify-full").ssl).toBeTruthy();
  expect(client("postgres://localhost/db?sslmode=require").ssl).toBeTruthy();
});

it("keeps the trust store path for pg without exposing it or opening it here", () => {
  const url = new URL(databaseConnectionString("postgres://db.example.test/database?sslrootcert=%2Ftmp%2Fqa.pem"));
  expect(url.searchParams.get("sslrootcert")).toBe("/tmp/qa.pem");
  expect(url.searchParams.get("sslmode")).toBe("verify-full");
});

it("refuses globally disabled verification and keeps malformed URL details out of errors", () => {
  vi.stubEnv("NODE_TLS_REJECT_UNAUTHORIZED", "0");
  expect(() => databaseConnectionString("postgres://db.example.test/library")).toThrow(/证书/);
  expect(() => databaseConnectionString("malformed configuration")).toThrow(/^数据库连接地址无效$/);
  expect(() => databaseConnectionString("https://db.example.test/library")).toThrow(/^数据库连接地址无效$/);
});
