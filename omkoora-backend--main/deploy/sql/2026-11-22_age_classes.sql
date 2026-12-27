-- الفئة العمرية من تاريخ الميلاد مباشرة (العميل، 2026-11-22).
--
--   البراعم 5–10 (buds) · الأشبال 11–13 (cubs) · الناشئون 14–16 (juniors)
--   الشباب 17–20 (youth) · الفريق الأولمبي 21–23 (olympic) · الفريق الأول فوق 23 (firstDegree)
--
-- players.class — تُضاف القيم الخمس الجديدة، وتبقى القديمة (young, rookies,
--                 secondDegree) لمن لا يُفهم تاريخ ميلاده.
-- players_class_before_age_2026_11_22 — نسخةٌ من فئة كل لاعب (والمحذوف حذفاً ناعماً) قبل
--                 أن يعيد النظام حسابها، للرجوع إليها (docs/age-classes.md). أعمدتها
--                 نسخةٌ من أعمدة players نفسها (النوع والترتيب)، ومفتاحها id.
--
-- الحساب نفسه لا يجري هنا: تتولاه المهمة الليلية (src/Schedule/ageClassRefresh.mjs)
-- أو scripts/refresh-age-classes.mjs مرةً بعد النشر.
--
-- Additive and idempotent — safe to re-run. No row changes in players.

SET @snapshot_exists := (SELECT COUNT(*) FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'players_class_before_age_2026_11_22');
SET @sql := IF(@snapshot_exists = 0,
    'CREATE TABLE players_class_before_age_2026_11_22 (PRIMARY KEY (id)) SELECT id, class FROM players',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @class_ready := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'players'
      AND COLUMN_NAME = 'class' AND COLUMN_TYPE LIKE '%olympic%');
SET @sql := IF(@class_ready = 0,
    'ALTER TABLE players MODIFY COLUMN class ENUM(''buds'',''cubs'',''juniors'',''youth'',''olympic'',''firstDegree'',''young'',''rookies'',''secondDegree'') NULL DEFAULT ''firstDegree''',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
