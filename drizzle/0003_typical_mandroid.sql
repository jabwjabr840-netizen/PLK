CREATE TABLE `access_keys` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`name` varchar(120) NOT NULL,
	`keyValue` varchar(128) NOT NULL,
	`category` enum('software','game','vpn','api') NOT NULL DEFAULT 'software',
	`status` enum('active','paused','revoked') NOT NULL DEFAULT 'active',
	`maxDevices` int NOT NULL DEFAULT 1,
	`usedDevices` int NOT NULL DEFAULT 0,
	`expiresAt` timestamp,
	`notes` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `access_keys_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `access_keys` ADD CONSTRAINT `access_keys_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `access_key_user_idx` ON `access_keys` (`userId`);--> statement-breakpoint
CREATE INDEX `access_key_status_idx` ON `access_keys` (`status`);--> statement-breakpoint
CREATE INDEX `access_key_expiry_idx` ON `access_keys` (`expiresAt`);