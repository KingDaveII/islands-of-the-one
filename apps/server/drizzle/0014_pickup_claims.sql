CREATE TABLE "pickup_claims" (
	"kindled_id" uuid NOT NULL,
	"pickup_id" text NOT NULL,
	"telling_id" text NOT NULL,
	"taken_at" timestamp with time zone NOT NULL,
	CONSTRAINT "pickup_claims_kindled_id_pickup_id_pk" PRIMARY KEY("kindled_id","pickup_id")
);
--> statement-breakpoint
CREATE TABLE "pickup_pools" (
	"pickup_id" text NOT NULL,
	"world" text NOT NULL,
	"taken" integer NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "pickup_pools_pickup_id_world_pk" PRIMARY KEY("pickup_id","world")
);
--> statement-breakpoint
ALTER TABLE "pickup_claims" ADD CONSTRAINT "pickup_claims_kindled_id_kindled_id_fk" FOREIGN KEY ("kindled_id") REFERENCES "public"."kindled"("id") ON DELETE cascade ON UPDATE no action;