CREATE TABLE "pickup_pool_claims" (
	"kindled_id" uuid NOT NULL,
	"pickup_id" text NOT NULL,
	"world" text NOT NULL,
	"taken_at" timestamp with time zone NOT NULL,
	CONSTRAINT "pickup_pool_claims_kindled_id_pickup_id_world_pk" PRIMARY KEY("kindled_id","pickup_id","world")
);
--> statement-breakpoint
ALTER TABLE "pickup_pool_claims" ADD CONSTRAINT "pickup_pool_claims_kindled_id_kindled_id_fk" FOREIGN KEY ("kindled_id") REFERENCES "public"."kindled"("id") ON DELETE cascade ON UPDATE no action;