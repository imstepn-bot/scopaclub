CREATE TABLE `friendships` (
	`id` text PRIMARY KEY NOT NULL,
	`sender` text NOT NULL,
	`recipient` text NOT NULL,
	`accepted` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `invites` (
	`id` text PRIMARY KEY NOT NULL,
	`sender` text NOT NULL,
	`recipient` text NOT NULL,
	`code` text NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `match_details` (
	`id` text PRIMARY KEY NOT NULL,
	`uid` text NOT NULL,
	`match` text NOT NULL,
	`date` integer NOT NULL,
	`mode` text NOT NULL,
	`ranked` integer NOT NULL,
	`win` integer NOT NULL,
	`score` integer NOT NULL,
	`opponentScore` integer NOT NULL,
	`opponents` text NOT NULL,
	`scopes` integer NOT NULL,
	`sevens` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `profiles` (
	`uid` text PRIMARY KEY NOT NULL,
	`avatar` text NOT NULL,
	`theme` text NOT NULL,
	`back` text NOT NULL,
	`deck` text NOT NULL,
	`seen` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tournaments` (
	`code` text PRIMARY KEY NOT NULL,
	`state` text NOT NULL,
	`version` integer NOT NULL,
	`updated` integer NOT NULL
);
