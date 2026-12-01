import "dotenv/config";
import { getDatabase, MissingDatabaseConnectionError } from "@netlify/database";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import { drizzle as drizzleNode, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const localFallbackUrl = "postgresql://postgres@127.0.0.1:5433/app_db";

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
  __arenaNextJsDrizzleDb?: NodePgDatabase<typeof schema>;
};

function getConfiguredDatabaseUrl(): string | undefined {
  return (
    process.env.NETLIFY_DB_URL ||
    process.env.NETLIFY_DATABASE_URL ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_DATABASE_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.POSTGRES_URL_NON_POOLING ||
    process.env.STORAGE_DATABASE_URL ||
    process.env.STORAGE_POSTGRES_URL ||
    process.env.STORAGE_URL ||
    process.env.STORAGE_PRISMA_URL
  );
}

export function hasConfiguredDatabase(): boolean {
  return Boolean(getConfiguredDatabaseUrl() || process.env.NODE_ENV !== "production");
}

function shouldUseSsl(connectionString: string): boolean {
  try {
    const parsed = new URL(connectionString);
    const sslMode = parsed.searchParams.get("sslmode");
    if (sslMode === "disable") return false;
    if (sslMode) return true;
    const host = parsed.hostname.toLowerCase();
    return host !== "127.0.0.1" && host !== "localhost" && host !== "postgres";
  } catch {
    return false;
  }
}

function createDb(): NodePgDatabase<typeof schema> {
  try {
    const netlifyDb = getDatabase();
    if (netlifyDb.driver === "serverless") {
      return drizzleNeon(netlifyDb.pool, { schema }) as unknown as NodePgDatabase<typeof schema>;
    }
    return drizzleNode(netlifyDb.pool, { schema });
  } catch (error) {
    if (!(error instanceof MissingDatabaseConnectionError)) {
      throw error;
    }
  }

  const databaseUrl = getConfiguredDatabaseUrl() || localFallbackUrl;

  const pool =
    globalForDb.__arenaNextJsPostgresqlPool ??
    new Pool({
      connectionString: databaseUrl,
      ssl: shouldUseSsl(databaseUrl) ? { rejectUnauthorized: false } : undefined,
    });

  if (process.env.NODE_ENV !== "production") {
    globalForDb.__arenaNextJsPostgresqlPool = pool;
  }

  return drizzleNode(pool, { schema });
}

export const db: NodePgDatabase<typeof schema> =
  globalForDb.__arenaNextJsDrizzleDb ?? createDb();

if (process.env.NODE_ENV !== "production") {
  globalForDb.__arenaNextJsDrizzleDb = db;
}
