CREATE INDEX `tls_cert_user_idx` ON `tls_certificates` (`userId`);--> statement-breakpoint
CREATE INDEX `tls_cert_domain_idx` ON `tls_certificates` (`domain`);--> statement-breakpoint
CREATE INDEX `tls_cert_status_idx` ON `tls_certificates` (`status`);