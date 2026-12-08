CREATE TYPE "public"."analysis_provider" AS ENUM('openai', 'local');--> statement-breakpoint
ALTER TABLE "camera_events" ADD COLUMN "motion_boxes" jsonb;--> statement-breakpoint
ALTER TABLE "camera_events" ADD COLUMN "analysis_provider" "analysis_provider";--> statement-breakpoint
ALTER TABLE "camera_events" ADD COLUMN "analysis_model" text;--> statement-breakpoint
UPDATE "camera_events" SET "analysis_provider" = 'local', "analysis_model" = 'qwen/qwen3-vl-4b' WHERE "analysis_status" = 'done';