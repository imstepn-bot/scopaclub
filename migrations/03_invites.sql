CREATE TABLE "invites" (
	"id" text PRIMARY KEY NOT NULL,
	"sender" text NOT NULL,
	"recipient" text NOT NULL,
	"code" text NOT NULL,
	"created" bigint NOT NULL
);
