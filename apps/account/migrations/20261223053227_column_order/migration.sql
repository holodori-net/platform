-- older versions keep working: the names stay, only the order of the columns changes
-- Postgres cannot move a column, so every table is made again with its columns
-- in the order of schema.ts and its rows are copied. A version that still runs
-- waits for the lock and then goes on with the new tables.
LOCK TABLE "account"."game_links", "account"."identities", "account"."notifications", "account"."rate_counters", "account"."sessions", "account"."users", "account"."verification_codes";
--> statement-breakpoint
CREATE TEMPORARY TABLE "old_game_links" ON COMMIT DROP AS SELECT * FROM "account"."game_links";
--> statement-breakpoint
CREATE TEMPORARY TABLE "old_identities" ON COMMIT DROP AS SELECT * FROM "account"."identities";
--> statement-breakpoint
CREATE TEMPORARY TABLE "old_notifications" ON COMMIT DROP AS SELECT * FROM "account"."notifications";
--> statement-breakpoint
CREATE TEMPORARY TABLE "old_rate_counters" ON COMMIT DROP AS SELECT * FROM "account"."rate_counters";
--> statement-breakpoint
CREATE TEMPORARY TABLE "old_sessions" ON COMMIT DROP AS SELECT * FROM "account"."sessions";
--> statement-breakpoint
CREATE TEMPORARY TABLE "old_users" ON COMMIT DROP AS SELECT * FROM "account"."users";
--> statement-breakpoint
CREATE TEMPORARY TABLE "old_verification_codes" ON COMMIT DROP AS SELECT * FROM "account"."verification_codes";
--> statement-breakpoint
DROP TABLE "account"."game_links", "account"."identities", "account"."notifications", "account"."rate_counters", "account"."sessions", "account"."users", "account"."verification_codes";
--> statement-breakpoint
CREATE TABLE "account"."game_links" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"user_id" uuid NOT NULL,
	"player_id" char(8) NOT NULL UNIQUE,
	"bound_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "account"."identities" (
	"provider" text,
	"subject" text,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "identities_pkey" PRIMARY KEY("provider","subject"),
	CONSTRAINT "identities_provider" CHECK ("provider" in ('google'))
);
--> statement-breakpoint
CREATE TABLE "account"."notifications" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"data" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone,
	CONSTRAINT "notifications_kind" CHECK ("kind" in ('profile_moved'))
);
--> statement-breakpoint
CREATE TABLE "account"."rate_counters" (
	"key" text,
	"window_start" timestamp with time zone,
	"count" integer NOT NULL,
	CONSTRAINT "rate_counters_pkey" PRIMARY KEY("key","window_start")
);
--> statement-breakpoint
CREATE TABLE "account"."sessions" (
	"token_hash" bytea PRIMARY KEY,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "account"."users" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"display_name" text NOT NULL,
	"email" text NOT NULL,
	"default_link_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_login_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "account"."verification_codes" (
	"user_id" uuid,
	"player_id" char(8),
	"code" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "verification_codes_pkey" PRIMARY KEY("user_id","player_id")
);
--> statement-breakpoint
INSERT INTO "account"."game_links" ("id", "user_id", "player_id", "bound_at") SELECT "id", "user_id", "player_id", "bound_at" FROM "old_game_links";
--> statement-breakpoint
INSERT INTO "account"."identities" ("provider", "subject", "user_id", "created_at") SELECT "provider", "subject", "user_id", "created_at" FROM "old_identities";
--> statement-breakpoint
INSERT INTO "account"."notifications" ("id", "user_id", "kind", "data", "created_at", "read_at") SELECT "id", "user_id", "kind", "data", "created_at", "read_at" FROM "old_notifications";
--> statement-breakpoint
INSERT INTO "account"."rate_counters" ("key", "window_start", "count") SELECT "key", "window_start", "count" FROM "old_rate_counters";
--> statement-breakpoint
INSERT INTO "account"."sessions" ("token_hash", "user_id", "created_at", "last_seen_at", "expires_at") SELECT "token_hash", "user_id", "created_at", "last_seen_at", "expires_at" FROM "old_sessions";
--> statement-breakpoint
INSERT INTO "account"."users" ("id", "display_name", "email", "default_link_id", "created_at", "last_login_at") SELECT "id", "display_name", "email", "default_link_id", "created_at", "last_login_at" FROM "old_users";
--> statement-breakpoint
INSERT INTO "account"."verification_codes" ("user_id", "player_id", "code", "expires_at") SELECT "user_id", "player_id", "code", "expires_at" FROM "old_verification_codes";
--> statement-breakpoint
CREATE INDEX "game_links_user_id" ON "account"."game_links" ("user_id");
--> statement-breakpoint
CREATE INDEX "identities_user_id" ON "account"."identities" ("user_id");
--> statement-breakpoint
CREATE INDEX "notifications_list" ON "account"."notifications" ("user_id","id");
--> statement-breakpoint
CREATE INDEX "notifications_unread" ON "account"."notifications" ("user_id") WHERE "read_at" is null;
--> statement-breakpoint
CREATE INDEX "sessions_user_id" ON "account"."sessions" ("user_id");
--> statement-breakpoint
CREATE INDEX "sessions_expires_at" ON "account"."sessions" ("expires_at");
--> statement-breakpoint
ALTER TABLE "account"."game_links" ADD CONSTRAINT "game_links_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "account"."users"("id") ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE "account"."identities" ADD CONSTRAINT "identities_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "account"."users"("id") ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE "account"."notifications" ADD CONSTRAINT "notifications_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "account"."users"("id") ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE "account"."sessions" ADD CONSTRAINT "sessions_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "account"."users"("id") ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE "account"."users" ADD CONSTRAINT "users_default_link_id_game_links_id_fkey" FOREIGN KEY ("default_link_id") REFERENCES "account"."game_links"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "account"."verification_codes" ADD CONSTRAINT "verification_codes_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "account"."users"("id") ON DELETE CASCADE;
