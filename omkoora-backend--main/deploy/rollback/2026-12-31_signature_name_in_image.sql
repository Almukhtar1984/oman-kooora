-- الرجوع عن «الصورة فيها الاسم والصفة» (deploy/sql/2026-12-31_signature_name_in_image.sql).
-- يُشغَّل يدوياً، وبقرارٍ من مدير المنصة وحده. apply-migrations.sh لا يقرأ هذا المجلد.
--
--   mysql <db> < deploy/rollback/2026-12-31_signature_name_in_image.sql
--
-- يُشغَّل بعد إرجاع كود الـAPI إلى النسخة السابقة: النسخة الجديدة تقرأ العمود وتكتبه.
-- يحذف العمود وحده، فيعود كل مستندٍ يكتب الاسم والصفة تحت التوقيع كما كان. ولا يمسّ
-- المستندات الموقّعة ولا سجل التدقيق.
--
-- آمن الإعادة: المرة الثانية لا تجد العمود.

SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'signature_assets' AND COLUMN_NAME = 'name_in_image');
SET @sql := IF(@has > 0, 'ALTER TABLE signature_assets DROP COLUMN name_in_image', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
