import "dotenv/config";

import { createApp } from "./app.js";
import { initializeDatabase } from "./db/init.js";
import { createDatabaseAdapter } from "./db/pool.js";

const port = Number(process.env.PORT ?? 3013);

async function main() {
  const db = await createDatabaseAdapter();
  await initializeDatabase(db);
  const app = createApp(db);

  app.listen(port, () => {
    console.log(`QuestLayer backend listening on http://localhost:${port}`);
  });
}

main().catch((error) => {
  console.error("Failed to start backend", error);
  process.exitCode = 1;
});
