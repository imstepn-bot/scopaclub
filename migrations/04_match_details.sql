CREATE TABLE "match_details" (
	"id" text PRIMARY KEY NOT NULL,
	"uid" text NOT NULL,
	"match" text NOT NULL,
	"date" bigint NOT NULL,
	"mode" text NOT NULL,
	"ranked" integer NOT NULL,
	"win" integer NOT NULL,
	"score" integer NOT NULL,
	"opponentScore" integer NOT NULL,
	"opponents" text NOT NULL,
	"scopes" integer NOT NULL,
	"sevens" integer NOT NULL
, "draw" integer DEFAULT 0 NOT NULL);
