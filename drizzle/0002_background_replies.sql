ALTER TYPE "public"."message_status" ADD VALUE 'streaming';--> statement-breakpoint
ALTER TABLE "message" ADD COLUMN "heartbeat_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "message" ADD COLUMN "cancel_requested_at" timestamp with time zone;