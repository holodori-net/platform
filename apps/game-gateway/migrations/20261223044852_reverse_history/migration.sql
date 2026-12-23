-- breaks older versions: player_history holds the old values now, in "previous"
ALTER TABLE "game"."player_history" RENAME COLUMN "changes" TO "previous";--> statement-breakpoint
-- Rows with the new values cannot stay. After the renaming, so that a version
-- that still runs adds none.
DELETE FROM "game"."player_history";--> statement-breakpoint
ALTER TABLE "game"."players" ADD COLUMN "history_from" date;--> statement-breakpoint
UPDATE "game"."players" SET "history_from" = (now() AT TIME ZONE 'Asia/Taipei')::date WHERE "profile" IS NOT NULL;
