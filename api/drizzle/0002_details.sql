CREATE TYPE "public"."risk_level" AS ENUM('none', 'low', 'medium', 'high');--> statement-breakpoint
ALTER TABLE "camera_events" ADD COLUMN "risk_level" "risk_level";--> statement-breakpoint
ALTER TABLE "camera_events" ADD COLUMN "details" jsonb;