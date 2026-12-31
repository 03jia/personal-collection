// @vitest-environment node
import { X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { afterEach, expect, it, vi } from "vitest";
import { databaseConnectionString } from "./connection.mjs";

afterEach(() => vi.unstubAllEnvs());

const supabaseCa = readFileSync("src/server/db/certs/prod-ca-2021.crt", "utf8");

it("bundles the public Supabase Root 2021 CA", () => {
  const root = new X509Certificate(supabaseCa);
  expect(root.ca).toBe(true);
  expect(root.fingerprint256).toBe("80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA");
});

it.each([
  "db.exampleproject.supabase.co:5432",
  "db.exampleproject.supabase.co:6543",
  "aws-0-ap-northeast-1.pooler.supabase.com:5432",
  "aws-1-ap-northeast-1.pooler.supabase.com:6543",
  "localhost:6543/database?host=aws-0-example.pooler.supabase.com",
])("loads the Supabase root in pg and verifies the hostname for %s", address => {
  const connectionString = databaseConnectionString(`postgres://${address}`);
  const client = new Client({ connectionString });
  expect(new URL(connectionString).searchParams.get("sslmode")).toBe("verify-full");
  expect(client.ssl).not.toHaveProperty("rejectUnauthorized", false);
  expect(client.ssl).not.toHaveProperty("checkServerIdentity");
  expect(client.ssl).toHaveProperty("ca", supabaseCa);
});

it.each([
  "db.exampleproject.supabase.co.example.org",
  "example.pooler.supabase.com.example.org",
  "notpooler.supabase.com",
  "exampleproject.supabase.co",
  "db.exampleproject.supabase.co/database?host=other.example.org",
])("does not change trust for %s", address => {
  const client = new Client({ connectionString: databaseConnectionString(`postgres://${address}`) });
  expect(client.ssl).toBeTruthy();
  expect(client.ssl).not.toHaveProperty("ca");
});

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

it.each(["db.example.test", "db.exampleproject.supabase.co"])("preserves an explicit trust store for %s", host => {
  const url = new URL(databaseConnectionString(`postgres://${host}/database?sslrootcert=%2Ftmp%2Fqa.pem`));
  expect(url.searchParams.get("sslrootcert")).toBe("/tmp/qa.pem");
  expect(url.searchParams.get("sslmode")).toBe("verify-full");
});

it("refuses globally disabled verification and keeps malformed URL details out of errors", () => {
  vi.stubEnv("NODE_TLS_REJECT_UNAUTHORIZED", "0");
  expect(() => databaseConnectionString("postgres://db.example.test/library")).toThrow(/证书/);
  expect(() => databaseConnectionString("malformed configuration")).toThrow(/^数据库连接地址无效$/);
  expect(() => databaseConnectionString("https://db.example.test/library")).toThrow(/^数据库连接地址无效$/);
});
