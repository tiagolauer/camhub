CREATE TYPE "public"."skip_reason" AS ENUM('no_motion');--> statement-breakpoint
ALTER TABLE "camera_events" ADD COLUMN "detections" jsonb;--> statement-breakpoint
ALTER TABLE "camera_events" ADD COLUMN "skip_reason" "skip_reason";