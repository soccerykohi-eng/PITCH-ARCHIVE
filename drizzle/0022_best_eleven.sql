CREATE TABLE IF NOT EXISTS `lineups` (
	`user_email` text PRIMARY KEY NOT NULL,
	`formation` text NOT NULL,
	`revision` text NOT NULL,
	FOREIGN KEY (`user_email`) REFERENCES `users`(`email`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `lineup_slots` (
	`user_email` text NOT NULL,
	`slot` integer NOT NULL,
	`card_id` text NOT NULL,
	PRIMARY KEY(`user_email`, `slot`),
	FOREIGN KEY (`user_email`) REFERENCES `lineups`(`user_email`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_email`,`card_id`) REFERENCES `collection`(`user_email`,`card_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `lineup_slots_user_email_card_id_unique` ON `lineup_slots` (`user_email`,`card_id`);
