-- «تسجيل عضو جديد»: المرفقات بأسمائها، والنادي يكتب ما يطلبه (العميل، 2026-12-06).
--
-- العميل: «البطاقة المدنية الوجه الأمامي والخلفي… هذا مسؤولية قانونية، نلغيها»،
-- «خلي النادي هو يكتب ايش المرفقات»، و«يرفق ويكتب اسمه: مرفق رقم واحد…».
--
-- attachments.label           — اسم المرفق كما كتبه الفريق، أو بند النادي الذي أُرفق له.
--                               NULL للمرفقات القديمة: تُعرض «مرفق n» كما كانت.
-- clubs.member_attachments    — قائمة JSON بما يطلبه النادي من مرفقات عند تسجيل عضو جديد.
--                               NULL: النادي لم يطلب شيئاً.
--
-- Additive only — no row changes. Idempotent — safe to re-run.

SET @has_label := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'attachments' AND COLUMN_NAME = 'label');
SET @sql := IF(@has_label = 0,
    'ALTER TABLE attachments ADD COLUMN label VARCHAR(100) NULL',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_required := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'clubs' AND COLUMN_NAME = 'member_attachments');
SET @sql := IF(@has_required = 0,
    'ALTER TABLE clubs ADD COLUMN member_attachments TEXT NULL',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
