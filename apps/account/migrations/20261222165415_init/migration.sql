CREATE TABLE "account"."game_links" (
	"bound_at" timestamp with time zone DEFAULT now() NOT NULL,
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"player_id" char(8) NOT NULL UNIQUE,
	"user_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "account"."identities" (
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"provider" text,
	"subject" text,
	"user_id" uuid NOT NULL,
	CONSTRAINT "identities_pkey" PRIMARY KEY("provider","subject"),
	CONSTRAINT "identities_provider" CHECK ("provider" in ('google'))
);
--> statement-breakpoint
CREATE TABLE "account"."notifications" (
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"data" jsonb NOT NULL,
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"kind" text NOT NULL,
	"read_at" timestamp with time zone,
	"user_id" uuid NOT NULL,
	CONSTRAINT "notifications_kind" CHECK ("kind" in ('profile_moved'))
);
--> statement-breakpoint
CREATE TABLE "account"."rate_counters" (
	"count" integer NOT NULL,
	"key" text,
	"window_start" timestamp with time zone,
	CONSTRAINT "rate_counters_pkey" PRIMARY KEY("key","window_start")
);
--> statement-breakpoint
CREATE TABLE "account"."sessions" (
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"token_hash" bytea PRIMARY KEY,
	"user_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "account"."users" (
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"default_link_id" uuid,
	"display_name" text NOT NULL,
	"email" text NOT NULL,
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"last_login_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "account"."verification_codes" (
	"code" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"player_id" char(8),
	"user_id" uuid,
	CONSTRAINT "verification_codes_pkey" PRIMARY KEY("user_id","player_id")
);
--> statement-breakpoint
CREATE INDEX "game_links_user_id" ON "account"."game_links" ("user_id");--> statement-breakpoint
CREATE INDEX "identities_user_id" ON "account"."identities" ("user_id");--> statement-breakpoint
CREATE INDEX "notifications_list" ON "account"."notifications" ("user_id","id");--> statement-breakpoint
CREATE INDEX "notifications_unread" ON "account"."notifications" ("user_id") WHERE "read_at" is null;--> statement-breakpoint
CREATE INDEX "sessions_user_id" ON "account"."sessions" ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_expires_at" ON "account"."sessions" ("expires_at");--> statement-breakpoint
ALTER TABLE "account"."game_links" ADD CONSTRAINT "game_links_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "account"."users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "account"."identities" ADD CONSTRAINT "identities_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "account"."users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "account"."notifications" ADD CONSTRAINT "notifications_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "account"."users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "account"."sessions" ADD CONSTRAINT "sessions_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "account"."users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "account"."users" ADD CONSTRAINT "users_default_link_id_game_links_id_fkey" FOREIGN KEY ("default_link_id") REFERENCES "account"."game_links"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "account"."verification_codes" ADD CONSTRAINT "verification_codes_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "account"."users"("id") ON DELETE CASCADE;