-- الرجوع عن تجديد الانتساب بمهلةٍ وقفل (deploy/sql/2026-12-31_team_renewal.sql). يُشغَّل يدوياً،
-- وبقرارٍ من مدير المنصة وحده. apply-migrations.sh لا يقرأ هذا المجلد.
--
--   mysql <db> < deploy/rollback/2026-12-31_team_renewal.sql
--
-- الترتيب:
--   1. أرجع كود الـAPI إلى النسخة السابقة أولاً. والقفل يسقط معه فوراً: الكود القديم لا يقرأ
--      هذه الأعمدة. فإن كان الرجوع للكود وحده يكفي، فلا حاجة لهذا الملف. الأعمدة الزائدة لا تضرّ القديم.
--   2. ثم هذا الملف إن أردت إزالة الأعمدة نفسها.
--
-- ما يضيع: مواعيد التذكيرات وخيار القفل وسجلّ إشعاراتها، ومهلة كل نادٍ. والمطالبات نفسها تبقى
-- كما هي، بمبالغها وإيصالاتها وحالاتها.
--
-- ما يبقى ولا يُمسّ: المطالبة المُعفاة (status = 'accepted', payment_method = 'waived')، وشهادتها
-- إن صدرت. تُعرض قبل الحذف أدناه ليُعرف عددها، وفي الكود القديم تُقرأ «معتمدة».
--
-- آمن الإعادة: المرة الثانية لا تجد ما تحذفه.

SELECT
    (SELECT COUNT(*) FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'request_payments' AND COLUMN_NAME = 'due_date') AS has_due_date,
    (SELECT COUNT(*) FROM request_payments WHERE payment_method = 'waived') AS waived_claims_kept;

-- المفتاح الخارجي على id_team قد يكون صار يستند إلى الفهرس الجديد: InnoDB يحذف فهرسه التلقائي بصمت حين
-- يُضاف فهرسٌ يبدأ بالعمود نفسه (جُرّب على قاعدةٍ أنشأها Sequelize: «Cannot drop index … needed in a foreign
-- key constraint»). فيُعطى فهرساً مفرداً أولاً إن لم يبقَ له غيره، ثم يُحذف الجديد.
SET @has := (SELECT COUNT(*) FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'request_payments' AND INDEX_NAME = 'idx_request_payments_team_due');
SET @other := (SELECT COUNT(*) FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'request_payments' AND COLUMN_NAME = 'id_team'
      AND SEQ_IN_INDEX = 1 AND INDEX_NAME <> 'idx_request_payments_team_due');
SET @sql := IF(@has > 0 AND @other = 0, 'CREATE INDEX idx_request_payments_team ON request_payments (id_team)', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(@has > 0, 'DROP INDEX idx_request_payments_team_due ON request_payments', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'request_payments' AND COLUMN_NAME = 'due_notices');
SET @sql := IF(@has > 0, 'ALTER TABLE request_payments DROP COLUMN due_notices', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'request_payments' AND COLUMN_NAME = 'lock_after_due');
SET @sql := IF(@has > 0, 'ALTER TABLE request_payments DROP COLUMN lock_after_due', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'request_payments' AND COLUMN_NAME = 'due_date');
SET @sql := IF(@has > 0, 'ALTER TABLE request_payments DROP COLUMN due_date', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'clubs' AND COLUMN_NAME = 'renewal_days');
SET @sql := IF(@has > 0, 'ALTER TABLE clubs DROP COLUMN renewal_days', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
