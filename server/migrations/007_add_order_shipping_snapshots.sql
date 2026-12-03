-- ETA is stored as a UTC wall-clock value, without an implicit timezone conversion.
ALTER TABLE don_hang
  ADD COLUMN shipping_address_snapshot JSON NULL,
  ADD COLUMN shipping_quote_snapshot JSON NULL,
  ADD COLUMN estimated_delivery_at DATETIME NULL COMMENT 'UTC';
