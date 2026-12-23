-- older versions keep working: the names stay, only the order of the columns changes
-- Postgres cannot move a column, so every table is made again with its columns
-- in the order of schema.ts and its rows are copied. A version that still runs
-- waits for the lock and then goes on with the new tables.
LOCK TABLE "game"."player_history", "game"."players";
--> statement-breakpoint
CREATE TEMPORARY TABLE "old_player_history" ON COMMIT DROP AS SELECT * FROM "game"."player_history";
--> statement-breakpoint
CREATE TEMPORARY TABLE "old_players" ON COMMIT DROP AS SELECT * FROM "game"."players";
--> statement-breakpoint
DROP TABLE "game"."player_history", "game"."players";
--> statement-breakpoint
CREATE TABLE "game"."player_history" (
	"player_ref" uuid,
	"captured_on" date,
	"previous" jsonb NOT NULL,
	CONSTRAINT "player_history_pkey" PRIMARY KEY("player_ref","captured_on")
);
--> statement-breakpoint
CREATE TABLE "game"."players" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"player_id" char(8) NOT NULL UNIQUE,
	"id_public" boolean NOT NULL,
	"name" text NOT NULL,
	"level" integer NOT NULL,
	"rating" bigint,
	"oshi_member_id" text,
	"fan_mark_id" text,
	"status_text" text NOT NULL,
	"avatar_source_url" text,
	"avatar_updated_at" timestamp with time zone,
	"emblems" jsonb,
	"profile" jsonb,
	"history_from" date,
	"synced_at" timestamp with time zone NOT NULL,
	"last_attempt_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
INSERT INTO "game"."player_history" ("player_ref", "captured_on", "previous") SELECT "player_ref", "captured_on", "previous" FROM "old_player_history";
--> statement-breakpoint
INSERT INTO "game"."players" ("id", "player_id", "id_public", "name", "level", "rating", "oshi_member_id", "fan_mark_id", "status_text", "avatar_source_url", "avatar_updated_at", "emblems", "profile", "history_from", "synced_at", "last_attempt_at") SELECT "id", "player_id", "id_public", "name", "level", "rating", "oshi_member_id", "fan_mark_id", "status_text", "avatar_source_url", "avatar_updated_at", "emblems", "profile", "history_from", "synced_at", "last_attempt_at" FROM "old_players";
--> statement-breakpoint
CREATE INDEX "players_last_attempt_at" ON "game"."players" ("last_attempt_at");
--> statement-breakpoint
ALTER TABLE "game"."player_history" ADD CONSTRAINT "player_history_player_ref_players_id_fkey" FOREIGN KEY ("player_ref") REFERENCES "game"."players"("id") ON DELETE CASCADE;
