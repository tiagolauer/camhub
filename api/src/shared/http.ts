import type { FastifyReply } from "fastify";
import type { ZodType, ZodTypeDef } from "zod";
import { appError, AppErrorCode, type AppError } from "./app-error.js";
import { err, ok, type Result } from "./result.js";

export const HTTP_CREATED = 201;
export const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const HTTP_INTERNAL_ERROR = 500;

export const parse = <T>(schema: ZodType<T, ZodTypeDef, unknown>, input: unknown): Result<T, AppError> => {
  const parsed = schema.safeParse(input);
  return parsed.success ? ok(parsed.data) : err(appError(AppErrorCode.Validation, parsed.error.message));
};

export const sendError = (reply: FastifyReply, error: AppError) => {
  if (error.code === AppErrorCode.Validation) {
    return reply.code(HTTP_BAD_REQUEST).send({ error: error.message });
  }
  if (error.code === AppErrorCode.NotFound) {
    return reply.code(HTTP_NOT_FOUND).send({ error: error.message });
  }
  reply.log.error({ err: error.cause, code: error.code }, error.message);
  return reply.code(HTTP_INTERNAL_ERROR).send({ error: "Internal error" });
};
