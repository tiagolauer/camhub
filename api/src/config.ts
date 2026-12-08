import { z } from "zod";
import { appError, AppErrorCode, type AppError } from "./shared/app-error.js";
import { err, ok, type Result } from "./shared/result.js";

const DEFAULT_PORT = 3000;

const configSchema = z.object({
  PORT: z.coerce.number().int().positive().default(DEFAULT_PORT),
  DATABASE_URL: z.string().url(),
});

export type AppConfig = {
  readonly port: number;
  readonly databaseUrl: string;
};

export const loadConfig = (env: NodeJS.ProcessEnv): Result<AppConfig, AppError> => {
  const parsed = configSchema.safeParse(env);
  if (!parsed.success) {
    return err(appError(AppErrorCode.InvalidConfig, parsed.error.message));
  }

  return ok({
    port: parsed.data.PORT,
    databaseUrl: parsed.data.DATABASE_URL,
  });
};
