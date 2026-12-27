-- العضوية بعد الانتقال الدائم (طلبات النادي، 2026-12-27).
--
-- اللاعب أو عضو الجهاز الفني ينتقل انتقالاً دائماً من نادٍ إلى آخر: سجلّ عضويته في ناديه
-- القديم لا يُحذف ولا يبقى عضواً حالياً — يظهر هناك «سابق — انتقل إلى نادي X» في تصفية
-- مستقلة، ولا يُعدّ في الأعضاء ولا في رسوم الاشتراك ولا في «حسابات الأعضاء».
--
-- assemblies.left_at       — يوم اعتماد الانتقال الدائم الذي خرج به من هذا النادي (NULL: عضوٌ حالي)
-- assemblies.left_to_club  — النادي الذي انتقل إليه
--
-- يُكتبان في معاملة الاعتماد النهائي نفسها، لسجلّ النادي المُرسِل وحده. ومن عاد إلى
-- ناديه القديم بانتقالٍ دائم لاحق يُعاد سجلّه نفسه برقمه (left_at = NULL) ويمرّ بطلب عضوية.
--
-- لا أثر رجعي: لا يُعلَّم أحدٌ من الانتقالات المعتمدة قبل هذا الترحيل.
-- left_to_club بترميز assemblies.id_club نفسه، يُقرأ من القاعدة، كي لا يختلف ترتيب الأحرف في الربط.
-- Additive and idempotent — safe to re-run. No row changes.

SET @cs := (SELECT CHARACTER_SET_NAME FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'assemblies' AND COLUMN_NAME = 'id_club');
SET @co := (SELECT COLLATION_NAME FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'assemblies' AND COLUMN_NAME = 'id_club');

SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'assemblies' AND COLUMN_NAME = 'left_at');
SET @sql := IF(@has = 0,
    'ALTER TABLE assemblies ADD COLUMN left_at DATE NULL AFTER subscription_date',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'assemblies' AND COLUMN_NAME = 'left_to_club');
SET @sql := IF(@has = 0,
    CONCAT('ALTER TABLE assemblies ADD COLUMN left_to_club CHAR(36) CHARACTER SET ', IFNULL(@cs, 'utf8mb4'),
           ' COLLATE ', IFNULL(@co, 'utf8mb4_bin'), ' NULL AFTER left_at'),
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
