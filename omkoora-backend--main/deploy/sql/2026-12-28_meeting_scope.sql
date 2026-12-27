-- صلاحيات الاجتماعات بحسب اللجنة ونوع الاجتماع (القسم 16 من وثيقة الاجتماعات، 2026-12-28).
--
-- «يجب أن تكون الصلاحيات مستقلة لكل نادٍ، وقابلة للتخصيص حسب المستخدم واللجنة ونوع الاجتماع».
-- رموز الاجتماعات (عرض، إضافة، تعديل، حذف، اعتماد المحاضر) تعمل داخل نطاقٍ لكل حساب:
--
-- permissions.meeting_scope — NULL: كل الاجتماعات (كما كان كل حسابٍ قبل هذا الترحيل).
--                             وإلا قائمةٌ مفصولة بفواصل: type:<id> لنوع اجتماع،
--                             committee:<id> للجنة، committees:all لكل اللجان.
--                             نصٌّ فارغ أو تالف = لا اجتماع من باب الرموز (لا يتّسع بالخطأ).
--
-- رئيس النادي ورئيس الفريق بلا نطاق دائماً، والمدعوّ والمسؤول عن التنفيذ يبقيان كما هما.
-- Additive and idempotent — safe to re-run. No row changes: كل الحسابات القائمة NULL.

SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'permissions' AND COLUMN_NAME = 'meeting_scope');
SET @sql := IF(@has = 0,
    'ALTER TABLE permissions ADD COLUMN meeting_scope TEXT NULL AFTER meeting',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
