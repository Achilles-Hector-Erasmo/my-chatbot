ALTER TABLE "conversation" ADD COLUMN "active_leaf_id" uuid;--> statement-breakpoint
ALTER TABLE "message" ADD COLUMN "parent_id" uuid;--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_parent_id_message_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."message"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "message_parent_idx" ON "message" USING btree ("parent_id");