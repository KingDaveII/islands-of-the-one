CREATE TABLE "runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kindled_id" uuid NOT NULL,
	"seed" bigint NOT NULL,
	"weapon" text NOT NULL,
	"rooms" jsonb,
	"slots" jsonb NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"status" text,
	"result" jsonb
);
--> statement-breakpoint
ALTER TABLE "kindled" ADD COLUMN "consumable_slots" jsonb;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_kindled_id_kindled_id_fk" FOREIGN KEY ("kindled_id") REFERENCES "public"."kindled"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "runs_kindled_id_idx" ON "runs" USING btree ("kindled_id");