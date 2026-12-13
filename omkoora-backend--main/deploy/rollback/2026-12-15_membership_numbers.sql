-- الرجوع عن deploy/sql/2026-12-15_membership_numbers.sql — يُشغَّل يدوياً، وبقرارٍ من
-- مدير المنصة وحده. apply-migrations.sh لا يقرأ هذا المجلد.
--
--   mysql <db> < deploy/rollback/2026-12-15_membership_numbers.sql
--
-- يُشغَّل بعد إرجاع كود الـAPI إلى النسخة السابقة: النسخة الجديدة تحتاج العدّاد لتسجيل
-- عضو، وتُرقّم عند تشغيلها من لا رقم له.
--
-- ما يعيده: كل صفٍّ في membership_number_backfill إلى رقمه وناديه كما كانا قبل الترحيل.
-- ما لا يمسّه: من سُجّل أو اعتُمد أو استُورد بعد الترحيل يبقى رقمه — لم يكن له ما قبله.
-- وأي تعديل آخر على العضو (اسمه، هاتفه، اشتراكه) يبقى كما هو.
--
-- الأرقام التي أعطاها الترحيل تُفقد، وإعادة الترحيل بعد الرجوع قد تعطي العضو رقماً آخر:
-- فالرجوع في الساعات الأولى، قبل أن يطبع نادٍ أرقامه أو يوزّعها.
--
-- آمن الإعادة: بعد النجاح يفرغ الجدول، فلا تجد الإعادة ما تعيده.

-- إعادة تشغيل الملف بعد نجاحه: الجدولان قد لا يوجدان.
CREATE TABLE IF NOT EXISTS membership_number_backfill (
    id_assembly CHAR(36) CHARACTER SET utf8mb3 COLLATE utf8mb3_bin NOT NULL PRIMARY KEY,
    action      VARCHAR(20) NOT NULL,
    old_id_club CHAR(36) CHARACTER SET utf8mb3 COLLATE utf8mb3_bin NULL,
    old_number  VARCHAR(50) NULL,
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

START TRANSACTION;

SELECT action, COUNT(*) AS rows_to_restore FROM membership_number_backfill GROUP BY action;

-- النادي يُعاد لمن ربطه الترحيل وحده؛ غيره لم يتغيّر ناديه.
UPDATE assemblies a
JOIN membership_number_backfill b ON b.id_assembly = a.id
SET a.membership_number = b.old_number,
    a.id_club = IF(b.action = 'linked', b.old_id_club, a.id_club);

-- يجب أن يكون صفراً.
SELECT COUNT(*) AS not_restored
FROM assemblies a JOIN membership_number_backfill b ON b.id_assembly = a.id
WHERE NOT (a.membership_number <=> b.old_number)
   OR (b.action = 'linked' AND NOT (a.id_club <=> b.old_id_club));

DELETE FROM membership_number_backfill;

COMMIT;

-- id_club مفتاحٌ أجنبي يحتاج فهرساً يبدأ به. وMySQL قد يحذف الفهرس الذي أنشأه له تلقائياً
-- حين يُضاف فهرسٌ مركّب يكفيه — فيُعاد معه إن غاب، وإلا رُفض الإسقاط.
SET @has_idx := (SELECT COUNT(*) FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'assemblies' AND INDEX_NAME = 'uq_assemblies_club_number');
SET @has_fk_idx := (SELECT COUNT(*) FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'assemblies' AND COLUMN_NAME = 'id_club'
      AND SEQ_IN_INDEX = 1 AND INDEX_NAME <> 'uq_assemblies_club_number');
SET @sql := IF(@has_idx = 0, 'SELECT 1', IF(@has_fk_idx > 0,
    'ALTER TABLE assemblies DROP INDEX uq_assemblies_club_number',
    'ALTER TABLE assemblies ADD INDEX id_club (id_club), DROP INDEX uq_assemblies_club_number'));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

DROP TABLE IF EXISTS membership_counters;

-- يُنسى من السجلّ، فيُعاد تطبيقه مع نشرٍ لاحق إن أُريد.
SET @has_ledger := (SELECT COUNT(*) FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'schema_migrations');
SET @sql := IF(@has_ledger > 0,
    'DELETE FROM schema_migrations WHERE filename = ''2026-12-15_membership_numbers.sql''', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
