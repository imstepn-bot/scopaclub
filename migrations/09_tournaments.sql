CREATE TABLE "tournaments" (
	"code" text PRIMARY KEY NOT NULL,
	"state" text NOT NULL,
	"version" integer NOT NULL,
	"updated" bigint NOT NULL
);
