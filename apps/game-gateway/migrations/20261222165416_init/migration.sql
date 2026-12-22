CREATE TABLE "game"."player_history" (
	"captured_on" date,
	"changes" jsonb NOT NULL,
	"player_ref" uuid,
	CONSTRAINT "player_history_pkey" PRIMARY KEY("player_ref","captured_on")
);
--> statement-breakpoint
CREATE TABLE "game"."players" (
	"avatar_source_url" text,
	"avatar_updated_at" timestamp with time zone,
	"emblems" jsonb,
	"fan_mark_id" text,
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"id_public" boolean NOT NULL,
	"last_attempt_at" timestamp with time zone NOT NULL,
	"level" integer NOT NULL,
	"name" text NOT NULL,
	"oshi_member_id" text,
	"player_id" char(8) NOT NULL UNIQUE,
	"profile" jsonb,
	"rating" bigint,
	"status_text" text NOT NULL,
	"synced_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "players_last_attempt_at" ON "game"."players" ("last_attempt_at");--> statement-breakpoint
ALTER TABLE "game"."player_history" ADD CONSTRAINT "player_history_player_ref_players_id_fkey" FOREIGN KEY ("player_ref") REFERENCES "game"."players"("id") ON DELETE CASCADE;