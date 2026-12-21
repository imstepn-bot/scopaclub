CREATE TABLE "friendships" (
	"id" text PRIMARY KEY NOT NULL,
	"sender" text NOT NULL,
	"recipient" text NOT NULL,
	"accepted" integer NOT NULL
);
