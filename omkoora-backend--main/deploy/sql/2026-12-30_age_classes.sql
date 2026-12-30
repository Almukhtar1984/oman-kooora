-- الفئة العمرية من تاريخ الميلاد مباشرة (العميل، 2026-11-22). يُنشر بعد إصلاح تواريخ الميلاد
-- (2026-12-30).
--
--   البراعم 5–10 (buds) · الأشبال 11–13 (cubs) · الناشئون 14–16 (juniors)
--   الشباب 17–20 (youth) · الفريق الأولمبي 21–23 (olympic) · الفريق الأول فوق 23 (firstDegree)
--
-- 1. players_class_before_age_2026_12_30: نسخة الرجوع، أي فئة كل لاعب قبل أن يعيد النظام
--    حسابها، ومعهم المحذوف حذفاً ناعماً (docs/age-classes.md، deploy/rollback/2026-12-30_age_classes.sql).
--    - عمودا id وclass بنوعهما في players نفسه (من information_schema)، ومفتاحها id.
--    - تُبنى في جدولٍ مؤقت ثم تُسمّى باسمها، فلا يبقى بعد انقطاعٍ في منتصفها نسخةٌ ناقصة
--      باسمها الأخير.
--    - بلا CREATE TABLE … SELECT، لأن MySQL يرفضها حين يكون enforce_gtid_consistency مفعّلاً.
--    - تؤخذ مرةً واحدة: إن وُجدت لا تُلمس، فتبقى فئات ما قبل أول حساب.
-- 2. players.class: تُضاف القيم الخمس الجديدة، وتبقى القديمة (young, rookies, secondDegree)
--    لمن لا يُفهم تاريخ ميلاده.
--
-- الحساب نفسه لا يجري هنا. تتولاه المهمة الليلية (src/Schedule/ageClassRefresh.mjs)، أو
-- scripts/refresh-age-classes.mjs. والكود لا يكتب فئةً قبل اكتمال الخطوتين
-- (src/Helpers/ageClassSchema.mjs).
--
-- لا يتغيّر أي صفٍّ في players. إعادة التشغيل آمنة، وتعمل بقواعد STRICT.

-- صفٌّ قيمة فئته '' قد يوقف الخطوتين بقواعد STRICT: نسخه إلى عمودٍ بالنوع نفسه، وتغيير
-- الـENUM. و'' قيمةٌ رفضها MySQL قديماً بلا STRICT فحفظها فارغة. فالخطوتان تجريان بلا
-- STRICT في هذه الجلسة وحدها: كل القيم القديمة في القائمة الجديدة، و'' يبقى ''. ثم تعود
-- قواعد الجلسة كما كانت.
SELECT COUNT(*) AS players_with_empty_class FROM players WHERE class = '';
SET @saved_sql_mode := @@SESSION.sql_mode;
SET SESSION sql_mode := REPLACE(REPLACE(@@SESSION.sql_mode, 'STRICT_TRANS_TABLES', ''), 'STRICT_ALL_TABLES', '');

-- ─── 1. نسخة الرجوع ───
SET @snapshot_exists := (SELECT COUNT(*) FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'players_class_before_age_2026_12_30');

-- نوع العمود كما هو، ومعه ترميزه إن كان نصاً: CHAR(36) BINARY يبقى بترميزه وترتيبه.
SET @id_type := (SELECT CONCAT(COLUMN_TYPE,
        IF(CHARACTER_SET_NAME IS NULL, '', CONCAT(' CHARACTER SET ', CHARACTER_SET_NAME, ' COLLATE ', COLLATION_NAME)))
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'players' AND COLUMN_NAME = 'id');
SET @class_type := (SELECT CONCAT(COLUMN_TYPE,
        IF(CHARACTER_SET_NAME IS NULL, '', CONCAT(' CHARACTER SET ', CHARACTER_SET_NAME, ' COLLATE ', COLLATION_NAME)))
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'players' AND COLUMN_NAME = 'class');

-- بقايا محاولةٍ سابقة انقطعت قبل التسمية.
SET @sql := IF(@snapshot_exists = 0,
    'DROP TABLE IF EXISTS players_class_before_age_2026_12_30_tmp',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(@snapshot_exists = 0,
    CONCAT('CREATE TABLE players_class_before_age_2026_12_30_tmp (',
           'id ', @id_type, ' NOT NULL, ',
           'class ', @class_type, ' NULL, ',
           'PRIMARY KEY (id)) ENGINE=InnoDB'),
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(@snapshot_exists = 0,
    'INSERT INTO players_class_before_age_2026_12_30_tmp (id, class) SELECT id, class FROM players',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(@snapshot_exists = 0,
    'RENAME TABLE players_class_before_age_2026_12_30_tmp TO players_class_before_age_2026_12_30',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SELECT COUNT(*) AS players_in_age_class_snapshot FROM players_class_before_age_2026_12_30;

-- ─── 2. القيم الجديدة في players.class ───
SET @class_ready := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'players'
      AND COLUMN_NAME = 'class' AND COLUMN_TYPE LIKE '%''olympic''%');

SET @sql := IF(@class_ready = 0,
    'ALTER TABLE players MODIFY COLUMN class ENUM(''buds'',''cubs'',''juniors'',''youth'',''olympic'',''firstDegree'',''young'',''rookies'',''secondDegree'') NULL DEFAULT ''firstDegree''',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET SESSION sql_mode := @saved_sql_mode;
