-- A request ID remains reserved even after it is fenced or completed.
CREATE TABLE yeu_cau_huy_van_don (
    ma_yeu_cau BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    ma_van_don BIGINT UNSIGNED NOT NULL,
    cancel_request_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    status ENUM('RESERVED', 'DISPATCHING', 'NOT_SENT', 'REJECTED', 'UNKNOWN', 'CANCELLED')
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    created_by BIGINT UNSIGNED NOT NULL,
    result_code VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NULL,
    verified_ghn_status VARCHAR(50) CHARACTER SET ascii COLLATE ascii_bin NULL,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    dispatch_authorized_at DATETIME(6) NULL,
    finished_at DATETIME(6) NULL,

    open_shipment_id BIGINT UNSIGNED GENERATED ALWAYS AS (
        CASE WHEN status IN ('RESERVED', 'DISPATCHING', 'UNKNOWN') THEN ma_van_don END
    ) STORED,

    PRIMARY KEY (ma_yeu_cau),
    UNIQUE KEY uq_cancel_request_id (cancel_request_id),
    UNIQUE KEY uq_open_shipment_cancel (open_shipment_id),
    KEY idx_cancel_shipment_history (ma_van_don, ma_yeu_cau),
    KEY idx_cancel_creator (created_by),
    KEY idx_cancel_status_updated (status, updated_at),

    CONSTRAINT fk_cancel_attempt_shipment FOREIGN KEY (ma_van_don)
        REFERENCES van_don (ma_van_don) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT fk_cancel_attempt_creator FOREIGN KEY (created_by)
        REFERENCES tai_khoan (ma_tk) ON DELETE RESTRICT ON UPDATE RESTRICT,

    CONSTRAINT chk_cancel_request_length CHECK (CHAR_LENGTH(cancel_request_id) = 36),
    CONSTRAINT chk_cancel_finished CHECK (
        (status IN ('NOT_SENT', 'REJECTED', 'CANCELLED') AND finished_at IS NOT NULL)
        OR (status IN ('RESERVED', 'DISPATCHING', 'UNKNOWN') AND finished_at IS NULL)
    ),
    CONSTRAINT chk_cancel_dispatch CHECK (
        (status IN ('RESERVED', 'NOT_SENT') AND dispatch_authorized_at IS NULL)
        OR (status IN ('DISPATCHING', 'UNKNOWN', 'REJECTED') AND dispatch_authorized_at IS NOT NULL)
        OR status = 'CANCELLED'
    ),
    CONSTRAINT chk_cancel_result CHECK (
        (status IN ('RESERVED', 'DISPATCHING') AND result_code IS NULL)
        OR (status IN ('NOT_SENT', 'REJECTED', 'UNKNOWN', 'CANCELLED') AND result_code IS NOT NULL)
    ),
    CONSTRAINT chk_cancel_evidence CHECK (
        (status = 'CANCELLED' AND verified_ghn_status IS NOT NULL AND verified_ghn_status = 'cancel')
        OR (status = 'REJECTED' AND verified_ghn_status IS NOT NULL AND verified_ghn_status <> 'cancel')
        OR (status IN ('RESERVED', 'DISPATCHING', 'UNKNOWN', 'NOT_SENT') AND verified_ghn_status IS NULL)
    )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
