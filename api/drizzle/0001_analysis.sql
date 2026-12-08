CREATE TYPE "public"."analysis_status" AS ENUM('pending', 'done', 'failed', 'skipped');--> statement-breakpoint
ALTER TABLE "camera_events" ADD COLUMN "analysis_status" "analysis_status" DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "camera_events" ADD COLUMN "analysis_attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "camera_events" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "camera_events" ADD COLUMN "people" integer;--> statement-breakpoint
ALTER TABLE "camera_events" ADD COLUMN "vehicles" integer;--> statement-breakpoint
ALTER TABLE "camera_events" ADD COLUMN "relevant" boolean;--> statement-breakpoint
ALTER TABLE "camera_events" ADD COLUMN "analyzed_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "camera_events_analysis_idx" ON "camera_events" USING btree ("analysis_status","occurred_at");--> statement-breakpoint
UPDATE "camera_events" SET "analysis_status" = 'skipped';