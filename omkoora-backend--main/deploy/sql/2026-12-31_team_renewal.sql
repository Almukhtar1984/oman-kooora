-- تجديد انتساب الفرق السنوي بمهلةٍ وقفل (العميل، فيديو 2026-12-31 — src/Helpers/teamRenewal.mjs).
--
-- النادي يرسل من «الطلبات» تذكير «الرجاء تجديد شهادة الانتساب»: مطالبة «انتساب فريق للنادي» لسنةٍ
-- ومعها آخر موعد، وخيار «قفل لوحة الفريق بعد الموعد». وبعد الموعد لا يرى الفريق إلا صفحة التجديد.
--
-- request_payments:
--   due_date        آخر يومٍ للتجديد (بتوقيت مسقط، داخلٌ في المهلة). NULL: لا موعد ولا قفل.
--   lock_after_due  1: تُقفل لوحة الفريق بعد الموعد حتى يجدّد. 0 (الافتراضي): تذكيرٌ بلا قفل.
--   due_notices     ما أُرسل من إشعارات المهلة: «sent,7,1,locked».
-- clubs:
--   renewal_days    مدة النادي الافتراضية بالأيام (1 إلى 365). NULL: 30 يوماً.
--
-- لا قفل على أحدٍ بالنشر: كل المطالبات القائمة تأخذ due_date = NULL وlock_after_due = 0، ولا يُكتب
-- أي صفّ. والرجوع: deploy/rollback/2026-12-31_team_renewal.sql.
--
-- Additive only. Idempotent — safe to re-run (MySQL and MariaDB: information_schema, no IF NOT EXISTS).

SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'request_payments' AND COLUMN_NAME = 'due_date');
SET @sql := IF(@has = 0,
    'ALTER TABLE request_payments ADD COLUMN due_date DATE NULL AFTER year',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'request_payments' AND COLUMN_NAME = 'lock_after_due');
SET @sql := IF(@has = 0,
    'ALTER TABLE request_payments ADD COLUMN lock_after_due TINYINT(1) NOT NULL DEFAULT 0 AFTER due_date',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'request_payments' AND COLUMN_NAME = 'due_notices');
SET @sql := IF(@has = 0,
    'ALTER TABLE request_payments ADD COLUMN due_notices VARCHAR(40) NULL AFTER lock_after_due',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- كل طلبٍ من حساب فريقٍ يسأل: أعليه مطالبة تجديدٍ مضى موعدها؟ — بالفريق والموعد. وإن كان للمفتاح الخارجي
-- على id_team فهرسٌ أنشأه InnoDB تلقائياً فقد يحذفه بصمت ويستند إلى هذا (لا ضرر: يبدأ بـid_team). ملف
-- الرجوع يعيد له فهرساً مفرداً قبل أن يحذف هذا.
SET @has := (SELECT COUNT(*) FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'request_payments' AND INDEX_NAME = 'idx_request_payments_team_due');
SET @sql := IF(@has = 0,
    'CREATE INDEX idx_request_payments_team_due ON request_payments (id_team, due_date)',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'clubs' AND COLUMN_NAME = 'renewal_days');
SET @sql := IF(@has = 0,
    'ALTER TABLE clubs ADD COLUMN renewal_days SMALLINT NULL',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SELECT
    (SELECT COUNT(*) FROM request_payments WHERE due_date IS NOT NULL) AS claims_with_deadline,
    (SELECT COUNT(*) FROM request_payments WHERE lock_after_due = 1) AS claims_that_lock;
