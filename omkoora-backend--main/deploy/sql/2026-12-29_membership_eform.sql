-- «استمارة طلب العضوية» الإلكترونية (المالك، 2026-12-29).
--
-- كل طلب «تسجيل عضو جديد» يحمل استمارة طلب العضوية تُملأ من بياناته — بأي عمر — ومعها
-- «موافقة ولي الأمر» لمن دون 18 كما كانت. فللطلب الواحد اليوم أكثر من استمارة:
--
-- e_forms.form_type          — يُضاف 'membership'.
-- uq_e_forms_type_version    — الإصدار يُعدّ لكل نوعٍ في الطلب: (id_flow, form_type, version) بدل
--                              (id_flow, version)، فإصدار 1 من استمارة العضوية وإصدار 1 من موافقة
--                              ولي الأمر في طلبٍ واحد. يُضاف الجديد قبل حذف القديم: لا لحظة بلا قيد.
-- clubs.member_eform         — خيار النادي في «مرفقات تسجيل العضو»: يقبل الاستمارة الإلكترونية
--                              الموقّعة بدل الورقة المرفوعة (membership_form). 0 افتراضاً: الورقة
--                              مطلوبة كما كانت.
--
-- لا أثر رجعي: لا يُولَّد شيء للطلبات القائمة (تُولَّد الاستمارة عند فتح الطلب وحده).
-- Additive and idempotent — safe to re-run. No row changes.

ALTER TABLE e_forms MODIFY form_type ENUM('transfer','loan','resignation','guardian','membership') NOT NULL;

SET @has := (SELECT COUNT(*) FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'e_forms' AND INDEX_NAME = 'uq_e_forms_type_version');
SET @sql := IF(@has = 0,
    'ALTER TABLE e_forms ADD UNIQUE KEY uq_e_forms_type_version (id_flow, form_type, version)',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has := (SELECT COUNT(*) FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'e_forms' AND INDEX_NAME = 'uq_e_forms_version');
SET @sql := IF(@has > 0, 'ALTER TABLE e_forms DROP INDEX uq_e_forms_version', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'clubs' AND COLUMN_NAME = 'member_eform');
SET @sql := IF(@has = 0,
    'ALTER TABLE clubs ADD COLUMN member_eform TINYINT(1) NOT NULL DEFAULT 0 AFTER member_attachments',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
