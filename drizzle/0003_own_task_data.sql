CREATE TABLE "task" (
	"user_id" text NOT NULL,
	"google_id" text NOT NULL,
	"title" text NOT NULL,
	"due" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "task_user_id_google_id_pk" PRIMARY KEY("user_id","google_id")
);
--> statement-breakpoint
CREATE TABLE "task_sync" (
	"user_id" text PRIMARY KEY NOT NULL,
	"synced_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "task" ADD CONSTRAINT "task_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_sync" ADD CONSTRAINT "task_sync_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;