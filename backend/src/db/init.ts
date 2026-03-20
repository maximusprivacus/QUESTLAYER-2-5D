import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  applySeedDataset,
  buildSeedDataset,
  ensureEncounterTemplates,
  ensureBaseLayers,
  ensurePlaces,
  ensureRoutes
} from "../../../database/seed.ts";
import type { DatabaseAdapter } from "../types/domain.js";

const schemaPath = resolve(dirname(fileURLToPath(import.meta.url)), "../../../database/schema.sql");

export async function initializeDatabase(db: DatabaseAdapter) {
  const schemaSql = await readFile(schemaPath, "utf8");
  await db.query(schemaSql);
  await ensureBaseLayers(db);
  await ensurePlaces(db);
  await ensureEncounterTemplates(db);

  const result = await db.query<{ count: string }>("SELECT COUNT(*)::text AS count FROM zones");
  const zoneCount = Number(result.rows[0]?.count ?? 0);

  if (zoneCount === 0) {
    await applySeedDataset(db, buildSeedDataset());
  }

  await ensureRoutes(db);
}
