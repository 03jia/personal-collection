import { randomBytes, scryptSync } from "node:crypto";
import { Pool } from "pg";

const raw = process.env.DATABASE_URL ?? process.env.POSTGRES_URL_NON_POOLING ?? process.env.POSTGRES_URL;
if (!raw) {
  console.error("缺少 DATABASE_URL");
  process.exit(1);
}

const [command, email, password] = process.argv.slice(2);
if (!email) {
  console.error("用法:");
  console.error("  npm run user:reset -- <email> <新密码>   重置密码");
  console.error("  npm run user:delete -- <email>          删除账号及其全部数据");
  process.exit(1);
}

function hashPassword(value) {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(value.normalize("NFKC"), salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$${salt}$${derived.toString("hex")}`;
}

const url = new URL(raw);
url.searchParams.delete("sslmode");
url.searchParams.delete("uselibpqcompat");
const pool = new Pool({ connectionString: url.toString(), ssl: { rejectUnauthorized: false } });

try {
  const normalized = email.trim().toLowerCase();

  if (command === "reset") {
    if (!password || password.length < 10) {
      console.error("新密码至少 10 位");
      process.exit(1);
    }
    const result = await pool.query("update users set password_hash = $1 where email = $2", [
      hashPassword(password),
      normalized,
    ]);
    console.log(result.rowCount === 0 ? "没有找到该用户" : "密码已重置");
  } else if (command === "delete") {
    const result = await pool.query("delete from users where email = $1", [normalized]);
    console.log(result.rowCount === 0 ? "没有找到该用户" : "账号及其数据已删除");
  } else {
    console.error("未知命令，可用: reset / delete");
    process.exitCode = 1;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
