-- صورة توقيعٍ فيها اسم الموقّع وصفته (العميل، 2026-12-31).
--
-- العميل رفع صورة توقيعٍ فيها أصلاً اسم الرئيس وصفته، والمنصة تكتب تحتها اسم الحساب
-- و«مدير النادي» — في الخطاب الرسمي وفي شهادة الانتساب: «إذا ممكن ما تظهر هذه الكلمة، لأنه
-- ما حلو كذاك».
--
-- signature_assets.name_in_image: خيارٌ على صورة التوقيع نفسها، مطفأ افتراضياً، يغيّره
-- مدير التوقيع من «إعدادات التوقيع» عند الرفع وبعده. حين يعمل لا يُكتب الاسم والصفة تحت
-- الصورة في الخطاب والشهادة والمحضر والاستمارة. والمستند الموقّع يحمل id_signature_asset،
-- فتشغيله يصلح ما صدر قبله بالصورة نفسها، دون لمس signer_name ولا content_hash ولا سجل
-- التدقيق. والمستند بلا صورة يبقى باسمه وصفته مكتوبين.
--
-- إضافيٌّ وآمن الإعادة: لا يغيّر صفّاً. الرجوع: deploy/rollback/2026-12-31_signature_name_in_image.sql

SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'signature_assets' AND COLUMN_NAME = 'name_in_image');
SET @sql := IF(@has = 0,
    'ALTER TABLE signature_assets ADD COLUMN name_in_image TINYINT(1) NOT NULL DEFAULT 0 AFTER id_user',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
