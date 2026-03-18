import type { DatabaseAdapter } from "../types/domain.js";

interface DatabaseClientLike extends DatabaseAdapter {
  release?: () => void;
}

interface DatabaseWithConnect extends DatabaseAdapter {
  connect: () => Promise<DatabaseClientLike>;
}

function hasConnect(db: DatabaseAdapter): db is DatabaseWithConnect {
  return typeof (db as { connect?: unknown }).connect === "function";
}

export async function runInTransaction<T>(
  db: DatabaseAdapter,
  action: (transactionDb: DatabaseAdapter) => Promise<T>
) {
  if (!hasConnect(db)) {
    await db.query("BEGIN");
    try {
      const result = await action(db);
      await db.query("COMMIT");
      return result;
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    }
  }

  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const transactionDb: DatabaseAdapter = {
      query: client.query.bind(client)
    };
    const result = await action(transactionDb);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Keep the original error from the business action.
    }
    throw error;
  } finally {
    client.release?.();
  }
}
