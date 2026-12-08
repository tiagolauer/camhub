export enum AppErrorCode {
  InvalidConfig = "INVALID_CONFIG",
  Validation = "VALIDATION",
  NotFound = "NOT_FOUND",
  Database = "DATABASE",
}

export interface AppError {
  readonly code: AppErrorCode;
  readonly message: string;
  readonly cause?: unknown;
}

export const appError = (code: AppErrorCode, message: string, cause?: unknown): AppError => ({
  code,
  message,
  cause,
});
