import { loadConfig } from "./config.js";
import { createDatabase, runMigrations } from "./db/client.js";
import { buildServer } from "./server.js";

const LISTEN_HOST = "0.0.0.0";
const SHUTDOWN_SIGNALS = ["SIGINT", "SIGTERM"] as const;

const main = async (): Promise<number> => {
  const config = loadConfig(process.env);
  if (!config.ok) {
    console.error(config.error.message);
    return 1;
  }

  const database = createDatabase(config.value.databaseUrl);

  const migration = await runMigrations(database.db);
  if (!migration.ok) {
    console.error(migration.error.message, migration.error.cause);
    await database.close();
    return 1;
  }

  const app = buildServer(database.db);

  for (const signal of SHUTDOWN_SIGNALS) {
    process.once(signal, async () => {
      await app.close();
      await database.close();
      process.exit(0);
    });
  }

  await app.listen({ host: LISTEN_HOST, port: config.value.port });
  return 0;
};

const exitCode = await main();
if (exitCode !== 0) {
  process.exit(exitCode);
}
