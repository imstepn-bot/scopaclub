CREATE TABLE "profiles" (
	"uid" text PRIMARY KEY NOT NULL,
	"avatar" text NOT NULL,
	"theme" text NOT NULL,
	"back" text NOT NULL,
	"deck" text NOT NULL,
	"seen" bigint NOT NULL
);
