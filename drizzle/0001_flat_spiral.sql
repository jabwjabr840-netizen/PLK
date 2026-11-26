CREATE TABLE `tls_certificates` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`domain` varchar(253) NOT NULL,
	`contactEmail` varchar(320) NOT NULL,
	`status` enum('pending_dns','validating','issued','failed') NOT NULL DEFAULT 'pending_dns',
	`issuer` varchar(128) NOT NULL DEFAULT 'Let''s Encrypt',
	`acmeOrderUrl` text,
	`acmeAccountUrl` text,
	`encryptedAccountKey` text,
	`encryptedPrivateKey` text,
	`csrPem` text,
	`challengeName` varchar(255),
	`challengeValue` text,
	`certificatePem` text,
	`issuedAt` timestamp,
	`expiresAt` timestamp,
	`alertDays` int NOT NULL DEFAULT 14,
	`renewalLeadDays` int NOT NULL DEFAULT 30,
	`errorMessage` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `tls_certificates_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `tls_certificates` ADD CONSTRAINT `tls_certificates_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;