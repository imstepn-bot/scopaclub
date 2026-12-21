CREATE TABLE "sc_users" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"handle" text NOT NULL,
	"salt" text NOT NULL,
	"hash" text NOT NULL
, "gender" text);
