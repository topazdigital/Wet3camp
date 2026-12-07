CREATE TABLE IF NOT EXISTS `adverts` (
  `id`          int(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  `escort_id`   int(10) UNSIGNED DEFAULT NULL,
  `title`       varchar(200)     NOT NULL,
  `description` text             DEFAULT NULL,
  `image`       varchar(500)     DEFAULT NULL,
  `link`        varchar(500)     DEFAULT NULL,
  `position`    enum('banner','sidebar','card','popup') NOT NULL DEFAULT 'banner',
  `is_active`   tinyint(1)       NOT NULL DEFAULT 1,
  `starts_at`   datetime         DEFAULT NULL,
  `ends_at`     datetime         DEFAULT NULL,
  `created_at`  datetime         NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_adverts_position_active` (`position`, `is_active`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
