-- الدفع الإلكتروني عبر Paymob — المرحلة الأولى (2026-12-21).
--
-- payment_gateway_accounts   — حساب التاجر: صفٌّ للوضع التجريبي وصفٌّ للحقيقي، والمفعّل
--                              واحد. المفاتيح مشفّرة، يُدخلها السوبر أدمن من «الدفع
--                              الإلكتروني». الجدول يبدأ فارغاً: لا زرّ دفعٍ لأحد.
--                              id_club NULL: لكل الأندية؛ ومكتوباً: لفرق ذلك النادي
--                              وحده (حصر التجربة اليوم، وحساب كل نادٍ لاحقاً).
-- payment_transactions       — محاولة دفعٍ لمطالبةٍ واحدة، برقمنا الفريد (special_reference)
--                              ورقم طلب Paymob. رقم العملية فريد: لا تُحتسب مرتين.
-- payment_gateway_events     — كل إشعارٍ كما وصل، وهل صحّ توقيعه. يُضاف إليه فقط.
-- request_payments.payment_method, gateway_txn_id — online «مدفوع إلكترونياً» ورقم
--                              العملية، وonline_test دفعةٌ تجريبية بلا مال.
--
-- Additive only — no existing row changes, no backfill. Idempotent — safe to re-run.

CREATE TABLE IF NOT EXISTS payment_gateway_accounts (
    id                   VARCHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    provider             VARCHAR(20) NOT NULL DEFAULT 'paymob',
    mode                 ENUM('test','live') NOT NULL,
    id_club              CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    -- مشفّرة (AES-256-GCM) ولا تُعاد إلى الواجهة.
    secret_key           TEXT NULL,
    public_key           VARCHAR(255) NULL,
    hmac_secret          TEXT NULL,
    api_key              TEXT NULL,
    integration_card     VARCHAR(20) NULL,
    integration_omannet  VARCHAR(20) NULL,
    active               TINYINT(1) NOT NULL DEFAULT 0,
    id_updated_by        CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    createdAt            DATETIME NOT NULL,
    updatedAt            DATETIME NOT NULL,
    PRIMARY KEY (id),
    KEY idx_payment_gateway_accounts_active (provider, active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS payment_transactions (
    id                 CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_payment         CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_team            CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_club            CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    id_user            CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    id_account         VARCHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    provider           VARCHAR(20) NOT NULL DEFAULT 'paymob',
    mode               ENUM('test','live') NOT NULL,
    -- بالريال كما في المطالبة، وبالبيسة كما أُرسل إلى البوابة.
    amount             DECIMAL(10,3) NOT NULL,
    amount_minor       INT NOT NULL,
    currency           CHAR(3) NOT NULL,
    special_reference  VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    intention_id       VARCHAR(100) NULL,
    gateway_order_id   VARCHAR(40) NULL,
    gateway_txn_id     VARCHAR(40) NULL,
    status             ENUM('pending','paid','failed') NOT NULL DEFAULT 'pending',
    failure_reason     VARCHAR(255) NULL,
    -- مالٌ وصل ولم يُحتسب على مطالبته، أو عمليةٌ لم تطابق: يحتاج نظر إنسان.
    attention          VARCHAR(40) NULL,
    paid_at            DATETIME NULL,
    inquired_at        DATETIME NULL,
    createdAt          DATETIME NOT NULL,
    updatedAt          DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_payment_transactions_reference (special_reference),
    UNIQUE KEY uq_payment_transactions_order (provider, gateway_order_id),
    UNIQUE KEY uq_payment_transactions_txn (provider, gateway_txn_id),
    KEY idx_payment_transactions_payment (id_payment, status),
    KEY idx_payment_transactions_team (id_team)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS payment_gateway_events (
    id                 CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    provider           VARCHAR(20) NOT NULL DEFAULT 'paymob',
    source             ENUM('webhook','inquiry') NOT NULL,
    event_type         VARCHAR(40) NULL,
    verified           TINYINT(1) NOT NULL,
    gateway_txn_id     VARCHAR(40) NULL,
    gateway_order_id   VARCHAR(40) NULL,
    special_reference  VARCHAR(64) NULL,
    ip                 VARCHAR(64) NULL,
    payload            MEDIUMTEXT NOT NULL,
    createdAt          DATETIME(3) NOT NULL,
    PRIMARY KEY (id),
    KEY idx_payment_gateway_events_order (gateway_order_id),
    KEY idx_payment_gateway_events_created (createdAt)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── request_payments: «مدفوع إلكترونياً» ──

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'request_payments' AND COLUMN_NAME = 'payment_method');
SET @sql := IF(@has_col = 0,
    'ALTER TABLE request_payments ADD COLUMN payment_method VARCHAR(16) NULL',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'request_payments' AND COLUMN_NAME = 'gateway_txn_id');
SET @sql := IF(@has_col = 0,
    'ALTER TABLE request_payments ADD COLUMN gateway_txn_id VARCHAR(40) NULL',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
