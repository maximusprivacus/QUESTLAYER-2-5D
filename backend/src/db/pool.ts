import { Pool } from "pg";
import { newDb } from "pg-mem";

import type { DatabaseAdapter } from "../types/domain.js";

const DEFAULT_DATABASE_URL =
  process.env.DATABASE_URL ?? "postgres://questlayer:questlayer@localhost:5432/questlayer";

export async function createDatabaseAdapter(
  connectionString = DEFAULT_DATABASE_URL
): Promise<DatabaseAdapter> {
  if (process.env.QUESTLAYER_USE_IN_MEMORY_DB === "true") {
    const database = newDb({
      autoCreateForeignKeyIndices: true
    });
    const adapter = database.adapters.createPg();
    return new adapter.Pool() as unknown as DatabaseAdapter;
  }

  return new Pool({
    connectionString
  }) as unknown as DatabaseAdapter;
}
