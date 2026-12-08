import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { appError, AppErrorCode, type AppError } from "../shared/app-error.js";
import { err, ok, type Result } from "../shared/result.js";
import * as schema from "./schema.js";

const MIGRATIONS_FOLDER = "./drizzle";

export type Database = PostgresJsDatabase<typeof schema>;

export type DatabaseHandle = {
  readonly db: Database;
  readonly close: () => Promise<void>;
};

export const createDatabase = (url: string): DatabaseHandle => {
  const client = postgres(url);
  return {
    db: drizzle(client, { schema }),
    close: () => client.end(),
  };
};

export const runMigrations = async (db: Database): Promise<Result<void, AppError>> => {
  try {
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    return ok(undefined);
  } catch (cause) {
    return err(appError(AppErrorCode.Database, "Failed to run migrations", cause));
  }
};
