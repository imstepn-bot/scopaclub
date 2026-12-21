CREATE TABLE `direct_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`sender` text NOT NULL,
	`recipient` text NOT NULL,
	`body` text NOT NULL,
	`created` integer NOT NULL,
	`seen` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `dm_sender_recipient_date` ON `direct_messages` (`sender`,`recipient`,`created`);--> statement-breakpoint
CREATE INDEX `dm_recipient_seen` ON `direct_messages` (`recipient`,`seen`);--> statement-breakpoint
ALTER TABLE `users` ADD `gender` text;