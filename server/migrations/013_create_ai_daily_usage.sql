CREATE TABLE ai_daily_usage (
  usage_day DATE NOT NULL PRIMARY KEY,
  provider_calls INT UNSIGNED NOT NULL DEFAULT 0
) ENGINE=InnoDB;
