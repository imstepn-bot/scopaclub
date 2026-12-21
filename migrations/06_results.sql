CREATE TABLE "results" (
	"id" text PRIMARY KEY NOT NULL,
	"day" text NOT NULL,
	"uid" text NOT NULL,
	"win" integer NOT NULL,
	"points" integer NOT NULL
, "draw" integer DEFAULT 0 NOT NULL, "seq" bigserial);
