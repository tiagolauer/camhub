import { boolean, index, integer, jsonb, pgEnum, pgTable, real, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { analysisProviders, skipReasons, type AnalysisDetails } from "../modules/events/events.schema.js";
import type { Detection, MotionBox } from "../shared/motion-box.js";

export const cameraEventType = pgEnum("camera_event_type", ["motion"]);

export const analysisStatus = pgEnum("analysis_status", ["pending", "done", "failed", "skipped"]);

export const riskLevel = pgEnum("risk_level", ["none", "low", "medium", "high"]);

export const analysisProvider = pgEnum("analysis_provider", analysisProviders);

export const skipReason = pgEnum("skip_reason", skipReasons);

export const cameraEvents = pgTable(
  "camera_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    cameraId: text("camera_id").notNull(),
    type: cameraEventType("type").notNull(),
    score: real("score").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    analysisStatus: analysisStatus("analysis_status").notNull().default("pending"),
    analysisAttempts: integer("analysis_attempts").notNull().default(0),
    description: text("description"),
    people: integer("people"),
    vehicles: integer("vehicles"),
    relevant: boolean("relevant"),
    riskLevel: riskLevel("risk_level"),
    details: jsonb("details").$type<AnalysisDetails>(),
    motionBoxes: jsonb("motion_boxes").$type<MotionBox[][]>(),
    detections: jsonb("detections").$type<Detection[][]>(),
    skipReason: skipReason("skip_reason"),
    analysisProvider: analysisProvider("analysis_provider"),
    analysisModel: text("analysis_model"),
    analyzedAt: timestamp("analyzed_at", { withTimezone: true }),
  },
  (table) => [
    index("camera_events_camera_occurred_idx").on(table.cameraId, table.occurredAt),
    index("camera_events_analysis_idx").on(table.analysisStatus, table.occurredAt),
  ],
);

export type CameraEvent = typeof cameraEvents.$inferSelect;
export type NewCameraEvent = typeof cameraEvents.$inferInsert;
