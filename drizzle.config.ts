import { defineConfig } from "drizzle-kit";
import { databaseConnectionString } from "./src/server/db/connection.mjs";

export default defineConfig({
  schema: "./src/server/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: databaseConnectionString(process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? "postgres://localhost/placeholder"),
  },
});
