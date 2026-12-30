import { readFile } from "node:fs/promises";
import path from "node:path";
import { Pool } from "pg";
import { databaseConnectionString } from "../src/server/db/connection.mjs";

const raw = process.env.DATABASE_URL ?? process.env.POSTGRES_URL_NON_POOLING ?? process.env.POSTGRES_URL;
if (!raw) {
  console.error("缺少 DATABASE_URL");
  process.exit(1);
}

const pool = new Pool({ connectionString: databaseConnectionString(raw) });

const file = process.argv[2];
if (!file) {
  console.error("用法: node scripts/migrate.mjs drizzle/0000_xxx.sql");
  process.exit(1);
}

const sql = await readFile(path.resolve(file), "utf8");
const client = await pool.connect();
try {
  await client.query("begin");
  await client.query(sql);
  await client.query("commit");
  console.log(`migrated ${file}`);
} catch (error) {
  await client.query("rollback");
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
