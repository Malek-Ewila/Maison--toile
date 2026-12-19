CREATE TABLE `account` (
	`id` varchar(64) NOT NULL,
	`account_id` varchar(255) NOT NULL,
	`provider_id` varchar(64) NOT NULL,
	`user_id` varchar(64) NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` timestamp,
	`refresh_token_expires_at` timestamp,
	`scope` varchar(512),
	`password` text,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `account_id` PRIMARY KEY(`id`),
	CONSTRAINT `account_provider_account_unique` UNIQUE(`provider_id`,`account_id`)
);
--> statement-breakpoint
CREATE TABLE `session` (
	`id` varchar(64) NOT NULL,
	`expires_at` timestamp NOT NULL,
	`token` varchar(255) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	`ip_address` varchar(64),
	`user_agent` text,
	`user_id` varchar(64) NOT NULL,
	CONSTRAINT `session_id` PRIMARY KEY(`id`),
	CONSTRAINT `session_token_unique` UNIQUE(`token`)
);
--> statement-breakpoint
CREATE TABLE `user` (
	`id` varchar(64) NOT NULL,
	`name` varchar(160) NOT NULL,
	`email` varchar(254) NOT NULL,
	`email_verified` boolean NOT NULL DEFAULT false,
	`image` varchar(1024),
	`role` enum('receptionist','admin') NOT NULL DEFAULT 'receptionist',
	`active` boolean NOT NULL DEFAULT true,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `user_id` PRIMARY KEY(`id`),
	CONSTRAINT `user_email_unique` UNIQUE(`email`)
);
--> statement-breakpoint
CREATE TABLE `verification` (
	`id` varchar(64) NOT NULL,
	`identifier` varchar(255) NOT NULL,
	`value` text NOT NULL,
	`expires_at` timestamp NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `verification_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `cancellation_requests` (
	`id` varchar(36) NOT NULL,
	`reservation_id` varchar(36) NOT NULL,
	`initiated_by` enum('guest','staff') NOT NULL,
	`guest_reason` text,
	`status` enum('submitted','approved','declined') NOT NULL DEFAULT 'submitted',
	`reviewed_by_user_id` varchar(64),
	`reviewed_at` timestamp,
	`staff_reason` text,
	`refund_decision` enum('none','partial','full'),
	`refund_amount_minor` int,
	`refund_status` enum('recorded_not_processed'),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `cancellation_requests_id` PRIMARY KEY(`id`),
	CONSTRAINT `cancellation_requests_lifecycle_check` CHECK((
        `cancellation_requests`.`status` = 'submitted'
        AND `cancellation_requests`.`reviewed_by_user_id` IS NULL
        AND `cancellation_requests`.`reviewed_at` IS NULL
        AND `cancellation_requests`.`staff_reason` IS NULL
        AND `cancellation_requests`.`refund_decision` IS NULL
        AND `cancellation_requests`.`refund_amount_minor` IS NULL
        AND `cancellation_requests`.`refund_status` IS NULL
      ) OR (
        `cancellation_requests`.`status` = 'declined'
        AND `cancellation_requests`.`reviewed_by_user_id` IS NOT NULL
        AND `cancellation_requests`.`reviewed_at` IS NOT NULL
        AND CHAR_LENGTH(TRIM(`cancellation_requests`.`staff_reason`)) > 0
        AND `cancellation_requests`.`refund_decision` IS NULL
        AND `cancellation_requests`.`refund_amount_minor` IS NULL
        AND `cancellation_requests`.`refund_status` IS NULL
      ) OR (
        `cancellation_requests`.`status` = 'approved'
        AND `cancellation_requests`.`reviewed_by_user_id` IS NOT NULL
        AND `cancellation_requests`.`reviewed_at` IS NOT NULL
        AND CHAR_LENGTH(TRIM(`cancellation_requests`.`staff_reason`)) > 0
        AND `cancellation_requests`.`refund_decision` IS NOT NULL
        AND `cancellation_requests`.`refund_amount_minor` IS NOT NULL
        AND `cancellation_requests`.`refund_amount_minor` >= 0
        AND `cancellation_requests`.`refund_status` = 'recorded_not_processed'
      ))
);
--> statement-breakpoint
CREATE TABLE `payments` (
	`id` varchar(36) NOT NULL,
	`reservation_id` varchar(36) NOT NULL,
	`provider` varchar(32) NOT NULL DEFAULT 'demo',
	`provider_ref` varchar(191),
	`status` enum('pending','succeeded','failed','exception') NOT NULL DEFAULT 'pending',
	`amount_minor` int NOT NULL,
	`currency` char(3) NOT NULL DEFAULT 'EGP',
	`idempotency_key` varchar(128) NOT NULL,
	`failure_reason` varchar(255),
	`metadata` json,
	`processed_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `payments_id` PRIMARY KEY(`id`),
	CONSTRAINT `payments_provider_ref_unique` UNIQUE(`provider_ref`),
	CONSTRAINT `payments_idempotency_key_unique` UNIQUE(`idempotency_key`),
	CONSTRAINT `payments_amount_check` CHECK(`payments`.`amount_minor` > 0)
);
--> statement-breakpoint
CREATE TABLE `reservation_nights` (
	`reservation_id` varchar(36) NOT NULL,
	`stay_date` date NOT NULL,
	`guest_count` int NOT NULL,
	`base_rate_minor` int NOT NULL,
	`discount_minor` int NOT NULL DEFAULT 0,
	`net_rate_minor` int NOT NULL,
	`rate_rule_id` varchar(36),
	`rate_label` varchar(120),
	`offer_id` varchar(36),
	`offer_name` varchar(120),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `reservation_nights_reservation_id_stay_date_pk` PRIMARY KEY(`reservation_id`,`stay_date`),
	CONSTRAINT `reservation_nights_guest_count_check` CHECK(`reservation_nights`.`guest_count` >= 1),
	CONSTRAINT `reservation_nights_amounts_check` CHECK(`reservation_nights`.`base_rate_minor` >= 0 AND `reservation_nights`.`discount_minor` >= 0 AND `reservation_nights`.`net_rate_minor` >= 0),
	CONSTRAINT `reservation_nights_net_equation_check` CHECK(`reservation_nights`.`net_rate_minor` = `reservation_nights`.`base_rate_minor` - `reservation_nights`.`discount_minor`)
);
--> statement-breakpoint
CREATE TABLE `reservations` (
	`id` varchar(36) NOT NULL,
	`reference` varchar(24) NOT NULL,
	`room_id` varchar(36) NOT NULL,
	`room_type_id` varchar(36) NOT NULL,
	`guest_name` varchar(200) NOT NULL,
	`guest_email` varchar(254) NOT NULL,
	`guest_phone` varchar(32) NOT NULL,
	`guest_count` int NOT NULL,
	`check_in_date` date NOT NULL,
	`check_out_date` date NOT NULL,
	`status` enum('pending_payment','confirmed','checked_in','checked_out','cancelled','expired') NOT NULL DEFAULT 'pending_payment',
	`source` enum('online','phone') NOT NULL,
	`currency` char(3) NOT NULL DEFAULT 'EGP',
	`subtotal_minor` int NOT NULL,
	`discount_minor` int NOT NULL DEFAULT 0,
	`fees_minor` int NOT NULL DEFAULT 0,
	`total_minor` int NOT NULL,
	`deposit_rate_percent` decimal(5,2) NOT NULL,
	`deposit_due_minor` int NOT NULL,
	`offer_id` varchar(36),
	`offer_name` varchar(120),
	`hold_expires_at` timestamp,
	`confirmed_at` timestamp,
	`cancelled_at` timestamp,
	`checked_in_at` timestamp,
	`checked_out_at` timestamp,
	`cancellation_policy_text` text NOT NULL,
	`special_requests` text,
	`created_by_user_id` varchar(64),
	`updated_by_user_id` varchar(64),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `reservations_id` PRIMARY KEY(`id`),
	CONSTRAINT `reservations_reference_unique` UNIQUE(`reference`),
	CONSTRAINT `reservations_guest_count_check` CHECK(`reservations`.`guest_count` >= 1),
	CONSTRAINT `reservations_date_order_check` CHECK(`reservations`.`check_in_date` < `reservations`.`check_out_date`),
	CONSTRAINT `reservations_amounts_non_negative_check` CHECK(`reservations`.`subtotal_minor` >= 0 AND `reservations`.`discount_minor` >= 0 AND `reservations`.`fees_minor` >= 0 AND `reservations`.`total_minor` >= 0 AND `reservations`.`deposit_due_minor` >= 0),
	CONSTRAINT `reservations_total_equation_check` CHECK(`reservations`.`total_minor` = `reservations`.`subtotal_minor` - `reservations`.`discount_minor` + `reservations`.`fees_minor`),
	CONSTRAINT `reservations_deposit_rate_check` CHECK(`reservations`.`deposit_rate_percent` > 0 AND `reservations`.`deposit_rate_percent` <= 100),
	CONSTRAINT `reservations_deposit_due_check` CHECK(`reservations`.`deposit_due_minor` <= `reservations`.`total_minor`)
);
--> statement-breakpoint
CREATE TABLE `room_photos` (
	`id` varchar(36) NOT NULL,
	`room_type_id` varchar(36) NOT NULL,
	`url` varchar(1024) NOT NULL,
	`alt_text` varchar(255) NOT NULL,
	`sort_order` int NOT NULL DEFAULT 0,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `room_photos_id` PRIMARY KEY(`id`),
	CONSTRAINT `room_photos_sort_order_check` CHECK(`room_photos`.`sort_order` >= 0)
);
--> statement-breakpoint
CREATE TABLE `room_types` (
	`id` varchar(36) NOT NULL,
	`name` varchar(120) NOT NULL,
	`slug` varchar(120) NOT NULL,
	`description` text NOT NULL,
	`max_guests` int NOT NULL,
	`amenities` json NOT NULL,
	`active` boolean NOT NULL DEFAULT true,
	`sort_order` int NOT NULL DEFAULT 0,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `room_types_id` PRIMARY KEY(`id`),
	CONSTRAINT `room_types_slug_unique` UNIQUE(`slug`),
	CONSTRAINT `room_types_max_guests_check` CHECK(`room_types`.`max_guests` >= 1),
	CONSTRAINT `room_types_sort_order_check` CHECK(`room_types`.`sort_order` >= 0)
);
--> statement-breakpoint
CREATE TABLE `rooms` (
	`id` varchar(36) NOT NULL,
	`room_type_id` varchar(36) NOT NULL,
	`label` varchar(20) NOT NULL,
	`active` boolean NOT NULL DEFAULT true,
	`notes` text,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `rooms_id` PRIMARY KEY(`id`),
	CONSTRAINT `rooms_label_unique` UNIQUE(`label`)
);
--> statement-breakpoint
CREATE TABLE `audit_logs` (
	`id` varchar(36) NOT NULL,
	`actor_type` enum('staff','system','guest') NOT NULL,
	`actor_user_id` varchar(64),
	`action` varchar(80) NOT NULL,
	`entity_type` varchar(40) NOT NULL,
	`entity_id` varchar(64),
	`reservation_id` varchar(36),
	`summary` text,
	`metadata` json,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `audit_logs_id` PRIMARY KEY(`id`),
	CONSTRAINT `audit_logs_staff_actor_check` CHECK(`audit_logs`.`actor_type` <> 'staff' OR `audit_logs`.`actor_user_id` IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` varchar(100) NOT NULL,
	`value` json NOT NULL,
	`updated_by_user_id` varchar(64),
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `settings_key` PRIMARY KEY(`key`)
);
--> statement-breakpoint
CREATE TABLE `room_blocks` (
	`id` varchar(36) NOT NULL,
	`room_id` varchar(36) NOT NULL,
	`start_date` date NOT NULL,
	`end_date` date NOT NULL,
	`reason` varchar(255) NOT NULL,
	`created_by_user_id` varchar(64) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `room_blocks_id` PRIMARY KEY(`id`),
	CONSTRAINT `room_blocks_date_order_check` CHECK(`room_blocks`.`start_date` < `room_blocks`.`end_date`)
);
--> statement-breakpoint
CREATE TABLE `room_occupancy` (
	`room_id` varchar(36) NOT NULL,
	`stay_date` date NOT NULL,
	`reservation_id` varchar(36),
	`room_block_id` varchar(36),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `room_occupancy_room_id_stay_date_pk` PRIMARY KEY(`room_id`,`stay_date`),
	CONSTRAINT `room_occupancy_single_owner_check` CHECK((
        `room_occupancy`.`reservation_id` IS NOT NULL AND `room_occupancy`.`room_block_id` IS NULL
      ) OR (
        `room_occupancy`.`reservation_id` IS NULL AND `room_occupancy`.`room_block_id` IS NOT NULL
      ))
);
--> statement-breakpoint
CREATE TABLE `offer_room_types` (
	`offer_id` varchar(36) NOT NULL,
	`room_type_id` varchar(36) NOT NULL,
	CONSTRAINT `offer_room_types_offer_id_room_type_id_pk` PRIMARY KEY(`offer_id`,`room_type_id`)
);
--> statement-breakpoint
CREATE TABLE `offers` (
	`id` varchar(36) NOT NULL,
	`name` varchar(120) NOT NULL,
	`description` text,
	`discount_percent` decimal(5,2) NOT NULL,
	`min_nights` int NOT NULL DEFAULT 1,
	`valid_from` date NOT NULL,
	`valid_to` date NOT NULL,
	`active` boolean NOT NULL DEFAULT true,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `offers_id` PRIMARY KEY(`id`),
	CONSTRAINT `offers_discount_percent_check` CHECK(`offers`.`discount_percent` > 0 AND `offers`.`discount_percent` <= 100),
	CONSTRAINT `offers_min_nights_check` CHECK(`offers`.`min_nights` >= 1),
	CONSTRAINT `offers_valid_window_check` CHECK(`offers`.`valid_from` <= `offers`.`valid_to`)
);
--> statement-breakpoint
CREATE TABLE `rate_rule_rates` (
	`rate_rule_id` varchar(36) NOT NULL,
	`guest_count` int NOT NULL,
	`nightly_rate_minor` int NOT NULL,
	CONSTRAINT `rate_rule_rates_rate_rule_id_guest_count_pk` PRIMARY KEY(`rate_rule_id`,`guest_count`),
	CONSTRAINT `rate_rule_rates_guest_count_check` CHECK(`rate_rule_rates`.`guest_count` >= 1),
	CONSTRAINT `rate_rule_rates_rate_check` CHECK(`rate_rule_rates`.`nightly_rate_minor` > 0)
);
--> statement-breakpoint
CREATE TABLE `rate_rules` (
	`id` varchar(36) NOT NULL,
	`room_type_id` varchar(36) NOT NULL,
	`label` varchar(120) NOT NULL,
	`start_date` date NOT NULL,
	`end_date` date NOT NULL,
	`created_by_user_id` varchar(64),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `rate_rules_id` PRIMARY KEY(`id`),
	CONSTRAINT `rate_rules_date_order_check` CHECK(`rate_rules`.`start_date` < `rate_rules`.`end_date`)
);
--> statement-breakpoint
CREATE TABLE `room_type_base_rates` (
	`room_type_id` varchar(36) NOT NULL,
	`guest_count` int NOT NULL,
	`nightly_rate_minor` int NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `room_type_base_rates_room_type_id_guest_count_pk` PRIMARY KEY(`room_type_id`,`guest_count`),
	CONSTRAINT `room_type_base_rates_guest_count_check` CHECK(`room_type_base_rates`.`guest_count` >= 1),
	CONSTRAINT `room_type_base_rates_rate_check` CHECK(`room_type_base_rates`.`nightly_rate_minor` > 0)
);
--> statement-breakpoint
ALTER TABLE `account` ADD CONSTRAINT `account_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `session` ADD CONSTRAINT `session_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `cancellation_requests` ADD CONSTRAINT `cancellation_requests_reservation_id_reservations_id_fk` FOREIGN KEY (`reservation_id`) REFERENCES `reservations`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `cancellation_requests` ADD CONSTRAINT `cancellation_requests_reviewed_by_user_id_user_id_fk` FOREIGN KEY (`reviewed_by_user_id`) REFERENCES `user`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `payments` ADD CONSTRAINT `payments_reservation_id_reservations_id_fk` FOREIGN KEY (`reservation_id`) REFERENCES `reservations`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reservation_nights` ADD CONSTRAINT `reservation_nights_reservation_id_reservations_id_fk` FOREIGN KEY (`reservation_id`) REFERENCES `reservations`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reservation_nights` ADD CONSTRAINT `reservation_nights_rate_rule_id_rate_rules_id_fk` FOREIGN KEY (`rate_rule_id`) REFERENCES `rate_rules`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reservation_nights` ADD CONSTRAINT `reservation_nights_offer_id_offers_id_fk` FOREIGN KEY (`offer_id`) REFERENCES `offers`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reservations` ADD CONSTRAINT `reservations_room_id_rooms_id_fk` FOREIGN KEY (`room_id`) REFERENCES `rooms`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reservations` ADD CONSTRAINT `reservations_room_type_id_room_types_id_fk` FOREIGN KEY (`room_type_id`) REFERENCES `room_types`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reservations` ADD CONSTRAINT `reservations_offer_id_offers_id_fk` FOREIGN KEY (`offer_id`) REFERENCES `offers`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reservations` ADD CONSTRAINT `reservations_created_by_user_id_user_id_fk` FOREIGN KEY (`created_by_user_id`) REFERENCES `user`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reservations` ADD CONSTRAINT `reservations_updated_by_user_id_user_id_fk` FOREIGN KEY (`updated_by_user_id`) REFERENCES `user`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `room_photos` ADD CONSTRAINT `room_photos_room_type_id_room_types_id_fk` FOREIGN KEY (`room_type_id`) REFERENCES `room_types`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `rooms` ADD CONSTRAINT `rooms_room_type_id_room_types_id_fk` FOREIGN KEY (`room_type_id`) REFERENCES `room_types`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_actor_user_id_user_id_fk` FOREIGN KEY (`actor_user_id`) REFERENCES `user`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_reservation_id_reservations_id_fk` FOREIGN KEY (`reservation_id`) REFERENCES `reservations`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `settings` ADD CONSTRAINT `settings_updated_by_user_id_user_id_fk` FOREIGN KEY (`updated_by_user_id`) REFERENCES `user`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `room_blocks` ADD CONSTRAINT `room_blocks_room_id_rooms_id_fk` FOREIGN KEY (`room_id`) REFERENCES `rooms`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `room_blocks` ADD CONSTRAINT `room_blocks_created_by_user_id_user_id_fk` FOREIGN KEY (`created_by_user_id`) REFERENCES `user`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `room_occupancy` ADD CONSTRAINT `room_occupancy_room_id_rooms_id_fk` FOREIGN KEY (`room_id`) REFERENCES `rooms`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `room_occupancy` ADD CONSTRAINT `room_occupancy_reservation_id_reservations_id_fk` FOREIGN KEY (`reservation_id`) REFERENCES `reservations`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `room_occupancy` ADD CONSTRAINT `room_occupancy_room_block_id_room_blocks_id_fk` FOREIGN KEY (`room_block_id`) REFERENCES `room_blocks`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `offer_room_types` ADD CONSTRAINT `offer_room_types_offer_id_offers_id_fk` FOREIGN KEY (`offer_id`) REFERENCES `offers`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `offer_room_types` ADD CONSTRAINT `offer_room_types_room_type_id_room_types_id_fk` FOREIGN KEY (`room_type_id`) REFERENCES `room_types`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `rate_rule_rates` ADD CONSTRAINT `rate_rule_rates_rate_rule_id_rate_rules_id_fk` FOREIGN KEY (`rate_rule_id`) REFERENCES `rate_rules`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `rate_rules` ADD CONSTRAINT `rate_rules_room_type_id_room_types_id_fk` FOREIGN KEY (`room_type_id`) REFERENCES `room_types`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `rate_rules` ADD CONSTRAINT `rate_rules_created_by_user_id_user_id_fk` FOREIGN KEY (`created_by_user_id`) REFERENCES `user`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `room_type_base_rates` ADD CONSTRAINT `room_type_base_rates_room_type_id_room_types_id_fk` FOREIGN KEY (`room_type_id`) REFERENCES `room_types`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `account_user_id_idx` ON `account` (`user_id`);--> statement-breakpoint
CREATE INDEX `session_user_id_idx` ON `session` (`user_id`);--> statement-breakpoint
CREATE INDEX `verification_identifier_idx` ON `verification` (`identifier`);--> statement-breakpoint
CREATE INDEX `cancellation_requests_reservation_status_idx` ON `cancellation_requests` (`reservation_id`,`status`);--> statement-breakpoint
CREATE INDEX `cancellation_requests_reviewed_by_idx` ON `cancellation_requests` (`reviewed_by_user_id`);--> statement-breakpoint
CREATE INDEX `payments_reservation_id_idx` ON `payments` (`reservation_id`);--> statement-breakpoint
CREATE INDEX `payments_status_idx` ON `payments` (`status`);--> statement-breakpoint
CREATE INDEX `reservation_nights_stay_date_idx` ON `reservation_nights` (`stay_date`);--> statement-breakpoint
CREATE INDEX `reservation_nights_rate_rule_id_idx` ON `reservation_nights` (`rate_rule_id`);--> statement-breakpoint
CREATE INDEX `reservations_room_stay_idx` ON `reservations` (`room_id`,`check_in_date`,`check_out_date`);--> statement-breakpoint
CREATE INDEX `reservations_status_hold_idx` ON `reservations` (`status`,`hold_expires_at`);--> statement-breakpoint
CREATE INDEX `reservations_guest_email_idx` ON `reservations` (`guest_email`);--> statement-breakpoint
CREATE INDEX `reservations_stay_dates_idx` ON `reservations` (`check_in_date`,`check_out_date`);--> statement-breakpoint
CREATE INDEX `reservations_room_type_id_idx` ON `reservations` (`room_type_id`);--> statement-breakpoint
CREATE INDEX `room_photos_room_type_id_idx` ON `room_photos` (`room_type_id`);--> statement-breakpoint
CREATE INDEX `rooms_room_type_id_idx` ON `rooms` (`room_type_id`);--> statement-breakpoint
CREATE INDEX `audit_logs_reservation_created_idx` ON `audit_logs` (`reservation_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `audit_logs_created_at_idx` ON `audit_logs` (`created_at`);--> statement-breakpoint
CREATE INDEX `audit_logs_actor_user_id_idx` ON `audit_logs` (`actor_user_id`);--> statement-breakpoint
CREATE INDEX `audit_logs_entity_idx` ON `audit_logs` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE INDEX `room_blocks_room_dates_idx` ON `room_blocks` (`room_id`,`start_date`,`end_date`);--> statement-breakpoint
CREATE INDEX `room_occupancy_reservation_id_idx` ON `room_occupancy` (`reservation_id`);--> statement-breakpoint
CREATE INDEX `room_occupancy_room_block_id_idx` ON `room_occupancy` (`room_block_id`);--> statement-breakpoint
CREATE INDEX `room_occupancy_stay_date_idx` ON `room_occupancy` (`stay_date`);--> statement-breakpoint
CREATE INDEX `offer_room_types_room_type_id_idx` ON `offer_room_types` (`room_type_id`);--> statement-breakpoint
CREATE INDEX `offers_active_window_idx` ON `offers` (`active`,`valid_from`,`valid_to`);--> statement-breakpoint
CREATE INDEX `rate_rules_room_type_dates_idx` ON `rate_rules` (`room_type_id`,`start_date`,`end_date`);