import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { homedir } from "node:os";
import { join } from "node:path";

// NEXUS runs its own embedded PostgreSQL-compatible database. No external
// PostgreSQL service, account, or DATABASE_URL is required.
const dataDir =
  process.env.NEXUS_DATA_DIR ??
  join(process.env.LOCALAPPDATA || homedir(), "NexusOptimizer", "database");

type NexusGlobal = typeof globalThis & {
  __nexusPgliteClient?: PGlite;
  __nexusPgliteDb?: ReturnType<typeof drizzle>;
};

const globalForDb = globalThis as NexusGlobal;
const client =
  globalForDb.__nexusPgliteClient ??
  new PGlite(dataDir);

if (process.env.NODE_ENV !== "production") {
  globalForDb.__nexusPgliteClient = client;
}

export const db =
  globalForDb.__nexusPgliteDb ??
  drizzle(client);

if (process.env.NODE_ENV !== "production") {
  globalForDb.__nexusPgliteDb = db;
}
