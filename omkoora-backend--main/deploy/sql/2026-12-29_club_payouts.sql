-- أرصدة الأندية من الدفع الإلكتروني (2026-12-29). يحلّ محلّ 2026-12-25_club_payouts.sql الذي لم يُنشر قط.
--
-- رسوم الأندية تُدفع مبدئياً إلى حساب المنصة في Paymob (قرار صاحب المنصة 2026-12-29)، وتحوّل إدارة المنصة لكل
-- نادٍ ما تحصّل له. هذا الجدول يحفظ كل تحويل: مبلغه، وما خُصم معه (عمولة البوابة أو رسوم البنك)، وتاريخه ورقم
-- الحوالة وصورتها. والرصيد يُحسب: ما دُفع إلى حساب المنصة لمطالبات النادي (payment_transactions، id_account
-- لحساب المنصة) ناقص المحوَّل والمخصوم. وللأندية وحدها: تحصيلات الفرق إلى حساب الفريق (شرط العميل 2026-12-24).
--
-- club_payouts — لا يُحذف منه صف: التحويل المسجَّل خطأً يُلغى بسببه ويبقى.
--                mode يفصل تحويلات التجربة عن المال الحقيقي.
--
-- Additive only — no existing row changes, no backfill. Idempotent — safe to re-run.

CREATE TABLE IF NOT EXISTS club_payouts (
    id               CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_club          CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    mode             ENUM('test','live') NOT NULL DEFAULT 'live',
    amount           DECIMAL(10,3) NOT NULL,
    fees             DECIMAL(10,3) NOT NULL DEFAULT 0,
    transferred_at   DATE NOT NULL,
    bank_reference   VARCHAR(64) NULL,
    note             VARCHAR(255) NULL,
    attachment       VARCHAR(100) NULL,
    status           ENUM('recorded','cancelled') NOT NULL DEFAULT 'recorded',
    cancel_reason    VARCHAR(255) NULL,
    cancelled_at     DATETIME NULL,
    id_cancelled_by  CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    id_created_by    CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    createdAt        DATETIME NOT NULL,
    updatedAt        DATETIME NOT NULL,
    PRIMARY KEY (id),
    KEY idx_club_payouts_club (id_club, mode, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- الأرصدة تقرأ المعاملات المدفوعة بحسابها ووضعها، والكشف بناديها.
SET @has_idx := (SELECT COUNT(*) FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payment_transactions' AND INDEX_NAME = 'idx_payment_transactions_club');
SET @sql := IF(@has_idx = 0,
    'ALTER TABLE payment_transactions ADD KEY idx_payment_transactions_club (id_club, mode, status)',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_idx := (SELECT COUNT(*) FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payment_transactions' AND INDEX_NAME = 'idx_payment_transactions_account');
SET @sql := IF(@has_idx = 0,
    'ALTER TABLE payment_transactions ADD KEY idx_payment_transactions_account (id_account, mode, status)',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
