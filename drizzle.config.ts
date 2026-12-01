import "dotenv/config";
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./netlify/database/migrations",
  dbCredentials: {
    url:
      process.env.NETLIFY_DB_URL ||
      process.env.NETLIFY_DATABASE_URL ||
      process.env.DATABASE_URL ||
      process.env.POSTGRES_URL ||
      process.env.POSTGRES_DATABASE_URL ||
      process.env.STORAGE_DATABASE_URL ||
      process.env.STORAGE_URL ||
      "postgresql://postgres@127.0.0.1:5433/app_db",
  },
});
