-- NULL = unverified, 1 = legacy three-level GHN, 2 = current two-level GHN.
ALTER TABLE dia_chi
  MODIFY COLUMN quan_huyen VARCHAR(120) NULL,
  ADD COLUMN ghn_province_id INT UNSIGNED NULL,
  ADD COLUMN ghn_district_id INT UNSIGNED NULL,
  ADD COLUMN ghn_ward_code VARCHAR(20) NULL,
  ADD COLUMN ghn_ward_id_v2 INT UNSIGNED NULL,
  ADD COLUMN ghn_address_version TINYINT UNSIGNED NULL,
  ADD COLUMN latitude DECIMAL(9,6) NULL,
  ADD COLUMN longitude DECIMAL(9,6) NULL,
  ADD CONSTRAINT chk_dia_chi_coordinates CHECK (
    (latitude IS NULL AND longitude IS NULL)
    OR (latitude IS NOT NULL AND longitude IS NOT NULL
        AND latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180)
  ),
  ADD CONSTRAINT chk_dia_chi_ghn_address CHECK (
    (ghn_address_version IS NULL AND ghn_province_id IS NULL
      AND ghn_district_id IS NULL AND ghn_ward_code IS NULL AND ghn_ward_id_v2 IS NULL)
    OR ((ghn_address_version <=> 1)
      AND ghn_province_id IS NOT NULL AND ghn_province_id > 0
      AND ghn_district_id IS NOT NULL AND ghn_district_id > 0
      AND ghn_ward_code IS NOT NULL AND CHAR_LENGTH(TRIM(ghn_ward_code)) > 0
      AND ghn_ward_id_v2 IS NULL
      AND quan_huyen IS NOT NULL AND CHAR_LENGTH(TRIM(quan_huyen)) > 0)
    OR ((ghn_address_version <=> 2)
      AND ghn_province_id IS NOT NULL AND ghn_province_id > 0
      AND ghn_district_id IS NULL AND ghn_ward_code IS NULL
      AND ghn_ward_id_v2 IS NOT NULL AND ghn_ward_id_v2 > 0
      AND quan_huyen IS NULL)
  );
