import { and, asc, desc, eq, gte, sql } from "drizzle-orm";
import type { Database } from "../../db/client.js";
import { cameraEvents, type CameraEvent } from "../../db/schema.js";
import { appError, AppErrorCode, type AppError } from "../../shared/app-error.js";
import { err, ok, type Result } from "../../shared/result.js";
import type {
  CompleteAnalysisInput,
  CreateEventInput,
  ListEventsInput,
  SkipAnalysisInput,
} from "./events.schema.js";

const MAX_ANALYSIS_ATTEMPTS = 3;

export type EventsRepository = {
  readonly create: (input: CreateEventInput) => Promise<Result<CameraEvent, AppError>>;
  readonly list: (input: ListEventsInput) => Promise<Result<CameraEvent[], AppError>>;
  readonly get: (id: string) => Promise<Result<CameraEvent, AppError>>;
  readonly listPendingAnalysis: (limit: number) => Promise<Result<CameraEvent[], AppError>>;
  readonly completeAnalysis: (id: string, input: CompleteAnalysisInput) => Promise<Result<CameraEvent, AppError>>;
  readonly skipAnalysis: (id: string, input: SkipAnalysisInput) => Promise<Result<CameraEvent, AppError>>;
  readonly recordAnalysisFailure: (id: string) => Promise<Result<CameraEvent, AppError>>;
};

const attempt = async <T>(message: string, operation: () => Promise<T>): Promise<Result<T, AppError>> => {
  try {
    return ok(await operation());
  } catch (cause) {
    return err(appError(AppErrorCode.Database, message, cause));
  }
};

const requireRow = (id: string, rows: CameraEvent[]): Result<CameraEvent, AppError> => {
  const [row] = rows;
  if (!row) {
    return err(appError(AppErrorCode.NotFound, `Event ${id} not found`));
  }
  return ok(row);
};

const unwrapSingle = (id: string, result: Result<CameraEvent[], AppError>): Result<CameraEvent, AppError> =>
  result.ok ? requireRow(id, result.value) : result;

export const createEventsRepository = (db: Database): EventsRepository => ({
  create: async (input) => {
    const result = await attempt("Failed to create event", () => db.insert(cameraEvents).values(input).returning());
    return result.ok ? requireRow("new", result.value) : result;
  },

  list: ({ cameraId, since, limit }) =>
    attempt("Failed to list events", () =>
      db
        .select()
        .from(cameraEvents)
        .where(
          and(
            cameraId ? eq(cameraEvents.cameraId, cameraId) : undefined,
            since ? gte(cameraEvents.occurredAt, since) : undefined,
          ),
        )
        .orderBy(desc(cameraEvents.occurredAt))
        .limit(limit),
    ),

  get: async (id) => {
    const result = await attempt("Failed to get event", () =>
      db.select().from(cameraEvents).where(eq(cameraEvents.id, id)).limit(1),
    );
    return unwrapSingle(id, result);
  },

  listPendingAnalysis: (limit) =>
    attempt("Failed to list pending analyses", () =>
      db
        .select()
        .from(cameraEvents)
        .where(eq(cameraEvents.analysisStatus, "pending"))
        .orderBy(asc(cameraEvents.occurredAt))
        .limit(limit),
    ),

  completeAnalysis: async (id, input) => {
    const result = await attempt("Failed to save analysis", () =>
      db
        .update(cameraEvents)
        .set({ ...input, analysisStatus: "done", analyzedAt: new Date() })
        .where(eq(cameraEvents.id, id))
        .returning(),
    );
    return unwrapSingle(id, result);
  },

  skipAnalysis: async (id, { reason, motionBoxes, detections }) => {
    const result = await attempt("Failed to skip analysis", () =>
      db
        .update(cameraEvents)
        .set({ analysisStatus: "skipped", skipReason: reason, motionBoxes, detections, analyzedAt: new Date() })
        .where(eq(cameraEvents.id, id))
        .returning(),
    );
    return unwrapSingle(id, result);
  },

  recordAnalysisFailure: async (id) => {
    const result = await attempt("Failed to record analysis failure", () =>
      db
        .update(cameraEvents)
        .set({
          analysisAttempts: sql`${cameraEvents.analysisAttempts} + 1`,
          analysisStatus: sql`CASE WHEN ${cameraEvents.analysisAttempts} + 1 >= ${MAX_ANALYSIS_ATTEMPTS} THEN 'failed'::analysis_status ELSE 'pending'::analysis_status END`,
        })
        .where(eq(cameraEvents.id, id))
        .returning(),
    );
    return unwrapSingle(id, result);
  },
});
