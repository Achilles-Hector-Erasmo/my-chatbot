ALTER TABLE "tool_call" ALTER COLUMN "risk" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."tool_risk";--> statement-breakpoint
CREATE TYPE "public"."tool_risk" AS ENUM('read_only', 'low', 'high');--> statement-breakpoint
ALTER TABLE "tool_call" ALTER COLUMN "risk" SET DATA TYPE "public"."tool_risk" USING "risk"::"public"."tool_risk";--> statement-breakpoint
ALTER TABLE "message" ADD COLUMN "parts" jsonb;