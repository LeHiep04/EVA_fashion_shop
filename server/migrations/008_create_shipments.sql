
-- Migration 008: Quản lý vận đơn GHN.
-- Mỗi đơn hàng chỉ có tối đa một vận đơn đang hoạt động.
-- Không thay đổi dữ liệu đơn hàng hiện có.

CREATE TABLE `van_don` (
    `ma_van_don` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `ma_dh` BIGINT UNSIGNED NOT NULL,

    -- Định danh vận đơn
    `provider` VARCHAR(20) NOT NULL DEFAULT 'GHN',
    `attempt_no` INT UNSIGNED NOT NULL DEFAULT 1,
    `client_order_code` VARCHAR(50) NOT NULL,
    `ghn_order_code` VARCHAR(50) DEFAULT NULL,
    `ghn_shop_id` INT UNSIGNED NOT NULL,
    `environment` ENUM('STAGING', 'PRODUCTION') NOT NULL,

    -- Trạng thái xử lý phía EVA
    `trang_thai_xu_ly` ENUM(
        'CREATING',
        'CREATED',
        'FAILED',
        'UNKNOWN',
        'CANCELLING',
        'CANCELLED',
        'CANCEL_UNKNOWN'
    ) NOT NULL DEFAULT 'CREATING',

    -- Trạng thái vận chuyển thực tế từ GHN
    `trang_thai_ghn` VARCHAR(50) DEFAULT NULL,

    `is_active` TINYINT(1) NOT NULL DEFAULT 1,

    -- Chỉ một vận đơn hoạt động trên mỗi đơn hàng
    `active_order_id` BIGINT UNSIGNED
        GENERATED ALWAYS AS (
            CASE
                WHEN `is_active` = 1 THEN `ma_dh`
                ELSE NULL
            END
        ) STORED,

    -- Thông tin thanh toán và vận chuyển
    `cod_amount` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    `payment_type_id` TINYINT UNSIGNED NOT NULL DEFAULT 1,
    `phi_van_chuyen_thuc_te` DECIMAL(15,2) DEFAULT NULL,
    `estimated_delivery_at` DATETIME DEFAULT NULL COMMENT 'UTC',

    -- Payload nghiệp vụ, không chứa token hoặc API key
    `request_snapshot` JSON NOT NULL,

    -- Kiểm soát lỗi và người thực hiện
    `last_error_code` VARCHAR(100) DEFAULT NULL,
    `created_by` BIGINT UNSIGNED NOT NULL,

    -- Thời gian quản lý vận đơn
    `created_at` DATETIME NOT NULL,
    `updated_at` DATETIME NOT NULL,
    `ghn_created_at` DATETIME DEFAULT NULL COMMENT 'UTC',
    `last_synced_at` DATETIME DEFAULT NULL COMMENT 'UTC',
    `cancelled_at` DATETIME DEFAULT NULL COMMENT 'UTC',

    PRIMARY KEY (`ma_van_don`),

    -- Chống trùng số thứ tự vận đơn
    UNIQUE KEY `uq_shipment_attempt` (
        `ma_dh`,
        `attempt_no`
    ),

    -- Chống trùng mã tham chiếu nội bộ
    UNIQUE KEY `uq_shipment_client_code` (
        `provider`,
        `environment`,
        `ghn_shop_id`,
        `client_order_code`
    ),

    -- Chống trùng mã vận đơn thực tế
    UNIQUE KEY `uq_shipment_provider_code` (
        `provider`,
        `environment`,
        `ghn_shop_id`,
        `ghn_order_code`
    ),

    -- Chống tạo nhiều vận đơn hoạt động
    UNIQUE KEY `uq_active_shipment` (
        `active_order_id`
    ),

    -- Chỉ mục phục vụ quản trị và đối soát
    KEY `idx_shipment_status` (`trang_thai_xu_ly`),
    KEY `idx_shipment_ghn_status` (`trang_thai_ghn`),
    KEY `idx_shipment_created_at` (`created_at`),
    KEY `idx_shipment_created_by` (`created_by`),

    -- Quan hệ với đơn hàng
    CONSTRAINT `fk_shipment_order`
        FOREIGN KEY (`ma_dh`)
        REFERENCES `don_hang` (`ma_dh`)
        ON DELETE RESTRICT
        ON UPDATE RESTRICT,

    -- Quan hệ với tài khoản tạo vận đơn
    CONSTRAINT `fk_shipment_creator`
        FOREIGN KEY (`created_by`)
        REFERENCES `tai_khoan` (`ma_tk`)
        ON DELETE RESTRICT
        ON UPDATE RESTRICT,

    -- Kiểm tra dữ liệu định danh
    CONSTRAINT `chk_shipment_provider`
        CHECK (`provider` = 'GHN'),

    CONSTRAINT `chk_shipment_attempt`
        CHECK (`attempt_no` > 0),

    CONSTRAINT `chk_shipment_shop`
        CHECK (`ghn_shop_id` > 0),

    CONSTRAINT `chk_shipment_client_code`
        CHECK (
            CHAR_LENGTH(TRIM(`client_order_code`)) > 0
        ),

    CONSTRAINT `chk_shipment_ghn_code`
        CHECK (
            `ghn_order_code` IS NULL
            OR CHAR_LENGTH(TRIM(`ghn_order_code`)) > 0
        ),

    -- Kiểm tra dữ liệu tài chính
    CONSTRAINT `chk_shipment_cod`
        CHECK (`cod_amount` >= 0),

    CONSTRAINT `chk_shipment_payment_type`
        CHECK (`payment_type_id` = 1),

    CONSTRAINT `chk_shipment_actual_fee`
        CHECK (
            `phi_van_chuyen_thuc_te` IS NULL
            OR `phi_van_chuyen_thuc_te` >= 0
        ),

    -- Kiểm tra trạng thái hoạt động
    CONSTRAINT `chk_shipment_active`
        CHECK (
            (
                `trang_thai_xu_ly` IN (
                    'CREATING',
                    'CREATED',
                    'UNKNOWN',
                    'CANCELLING',
                    'CANCEL_UNKNOWN'
                )
                AND `is_active` = 1
            )
            OR
            (
                `trang_thai_xu_ly` IN (
                    'FAILED',
                    'CANCELLED'
                )
                AND `is_active` = 0
            )
        ),

    -- Vận đơn đã tạo hoặc đang hủy phải có mã GHN
    CONSTRAINT `chk_shipment_created_code`
        CHECK (
            `trang_thai_xu_ly` NOT IN (
                'CREATED',
                'CANCELLING',
                'CANCELLED',
                'CANCEL_UNKNOWN'
            )
            OR `ghn_order_code` IS NOT NULL
        ),

    -- Chỉ giải phóng vận đơn tạo thất bại
    -- khi chưa ghi nhận mã vận đơn GHN
    CONSTRAINT `chk_shipment_failed_code`
        CHECK (
            `trang_thai_xu_ly` <> 'FAILED'
            OR `ghn_order_code` IS NULL
        ),

    -- Snapshot phải là JSON object
    CONSTRAINT `chk_shipment_snapshot`
        CHECK (
            JSON_TYPE(`request_snapshot`) = 'OBJECT'
        ),

    -- Thời điểm hủy chỉ được ghi khi xác nhận hủy
    CONSTRAINT `chk_shipment_cancelled_at`
        CHECK (
            (
                `trang_thai_xu_ly` = 'CANCELLED'
                AND `cancelled_at` IS NOT NULL
            )
            OR
            (
                `trang_thai_xu_ly` <> 'CANCELLED'
                AND `cancelled_at` IS NULL
            )
        )

) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;
