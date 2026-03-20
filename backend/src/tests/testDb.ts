import { randomUUID } from "node:crypto";

import { DataType, newDb } from "pg-mem";

import { initializeDatabase } from "../db/init.js";
import type { DatabaseAdapter } from "../types/domain.js";

function createPgMemDatabase() {
  const database = newDb({
    autoCreateForeignKeyIndices: true
  });

  database.public.registerFunction({
    name: "gen_random_uuid",
    returns: DataType.uuid,
    implementation: () => randomUUID()
  });

  return database;
}

export async function createTestDatabase(): Promise<DatabaseAdapter> {
  const database = createPgMemDatabase();
  const adapter = database.adapters.createPg();
  const pool = new adapter.Pool() as unknown as DatabaseAdapter;
  await initializeDatabase(pool);
  return pool;
}

export async function createReusableTestDatabase(): Promise<{
  db: DatabaseAdapter;
  reset: () => void;
}> {
  const database = createPgMemDatabase();
  const adapter = database.adapters.createPg();
  const pool = new adapter.Pool() as unknown as DatabaseAdapter;
  await initializeDatabase(pool);
  const backup = database.backup();

  return {
    db: pool,
    reset: () => backup.restore()
  };
}
