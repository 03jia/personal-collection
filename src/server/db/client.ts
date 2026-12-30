import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { databaseConnectionString } from "./connection.mjs";
import * as schema from "./schema";

function connectionString(): string {
  const raw =
    process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? process.env.POSTGRES_URL_NON_POOLING;
  if (!raw) throw new Error("缺少 DATABASE_URL");

  return databaseConnectionString(raw);
}

let pool: Pool | null = null;

export function getPool(): Pool {
  if (!pool) {
    pool = new Pool({
      connectionString: connectionString(),
      max: 5,
      connectionTimeoutMillis: 10_000,
      idleTimeoutMillis: 30_000,
    });
    // pg 会移除掉线的空闲连接。未监听 error 会让后台断线成为未捕获异常。
    pool.on("error", () => {
      console.error("[db] idle connection lost");
    });
  }
  return pool;
}

export function getDb() {
  return drizzle(getPool(), { schema });
}

export type Db = ReturnType<typeof getDb>;
