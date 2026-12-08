CREATE TYPE "public"."camera_event_type" AS ENUM('motion');--> statement-breakpoint
CREATE TABLE "camera_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"camera_id" text NOT NULL,
	"type" "camera_event_type" NOT NULL,
	"score" real NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "camera_events_camera_occurred_idx" ON "camera_events" USING btree ("camera_id","occurred_at");