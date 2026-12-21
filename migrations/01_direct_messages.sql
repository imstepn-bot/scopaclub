CREATE TABLE "direct_messages" (
	"id" text PRIMARY KEY NOT NULL,
	"sender" text NOT NULL,
	"recipient" text NOT NULL,
	"body" text NOT NULL,
	"created" bigint NOT NULL,
	"seen" bigint NOT NULL
);
