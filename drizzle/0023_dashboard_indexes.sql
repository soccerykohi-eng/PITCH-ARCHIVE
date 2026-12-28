CREATE INDEX IF NOT EXISTS `idx_friendships_b_status` ON `friendships` (`user_b_email`,`status`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_notifications_user_ref_date` ON `notifications` (`user_email`,`reference_type`,`created_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_trades_proposer_status` ON `trades` (`proposer_email`,`status`,`updated_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_trades_recipient_status` ON `trades` (`recipient_email`,`status`,`updated_at`);