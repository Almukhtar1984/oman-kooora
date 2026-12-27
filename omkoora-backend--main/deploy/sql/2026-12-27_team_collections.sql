-- «المدفوعات والمطالبات المالية» في لوحة الفريق (2026-12-27).
--
-- الفريق يطالب أعضاءه وداعميه بالدفع (اشتراكات، مساهمات، دعم…)، والمال يذهب إلى حساب
-- الفريق في Paymob مباشرة (payment_gateway_accounts، owner_type = team).
--
-- team_collections        مطالبة تحصيل: العنوان والسبب والمبلغ (ثابت، أو مفتوح للدعم:
--                         amount NULL)، وتاريخ استحقاق اختياري، ورابطٌ عام مفتوح اختياري
--                         (public_token). الإلغاء يعطّل روابطها كلها.
-- team_collection_payers  دافعٌ واحد ورابطه العام الفريد (token: 256 بت، لا يُخمَّن):
--                         عضوٌ مسجّل (id_person)، أو شخصٌ غير مسجّل (اسم وهاتف اختياري لا
--                         يظهر في الصفحة العامة)، أو داعمٌ جاء من الرابط المفتوح. وحين يدفع:
--                         المبلغ ووقته ورقم العملية ورقم الإيصال. paid مع test: دفعةٌ تجريبية بلا
--                         مال — لا تُحسب، ويدفع صاحبها حقاً حين يصير الحساب حقيقياً. reversed:
--                         استُرجعت من لوحة Paymob — لا تُحسب.
-- payment_transactions.purpose
--                         claim (مطالبة رسوم request_payments، كما كانت) | collection
--                         (id_payment = الدافع في team_collection_payers).
--
-- Additive only — no existing row changes, no backfill. Idempotent — safe to re-run.

CREATE TABLE IF NOT EXISTS team_collections (
    id               CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_team          CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_club          CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    title            VARCHAR(150) NOT NULL,
    reason           ENUM('subscriptions','contributions','support','other') NOT NULL,
    note             VARCHAR(255) NULL,
    -- NULL: مبلغٌ مفتوح يختاره الداعم.
    amount           DECIMAL(10,3) NULL,
    due_date         DATE NULL,
    public_token     VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    status           ENUM('open','cancelled') NOT NULL DEFAULT 'open',
    cancelled_at     DATETIME NULL,
    id_created_by    CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    createdAt        DATETIME NOT NULL,
    updatedAt        DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_team_collections_public_token (public_token),
    KEY idx_team_collections_team (id_team, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS team_collection_payers (
    id               CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_collection    CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_team          CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    kind             ENUM('member','guest','public') NOT NULL,
    id_person        CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    name             VARCHAR(150) NOT NULL,
    -- للفريق وحده (مشاركة الرابط عبر واتساب) — لا يظهر في الصفحة العامة.
    phone            VARCHAR(20) NULL,
    token            VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    amount           DECIMAL(10,3) NULL,
    status           ENUM('unpaid','paid','reversed') NOT NULL DEFAULT 'unpaid',
    paid_amount      DECIMAL(10,3) NULL,
    paid_at          DATETIME NULL,
    gateway_txn_id   VARCHAR(40) NULL,
    receipt_no       VARCHAR(32) NULL,
    id_transaction   CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    test             TINYINT(1) NOT NULL DEFAULT 0,
    createdAt        DATETIME NOT NULL,
    updatedAt        DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_team_collection_payers_token (token),
    UNIQUE KEY uq_team_collection_payers_receipt (receipt_no),
    KEY idx_team_collection_payers_collection (id_collection, status),
    KEY idx_team_collection_payers_team (id_team, status, paid_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payment_transactions' AND COLUMN_NAME = 'purpose');
SET @sql := IF(@has = 0,
    "ALTER TABLE payment_transactions ADD COLUMN purpose VARCHAR(20) NOT NULL DEFAULT 'claim' AFTER id",
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
