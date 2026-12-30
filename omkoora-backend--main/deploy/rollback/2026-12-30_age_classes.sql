-- الرجوع عن الفئات العمرية من تاريخ الميلاد (deploy/sql/2026-12-30_age_classes.sql). يُشغَّل
-- يدوياً، وبقرارٍ من مدير المنصة وحده. apply-migrations.sh لا يقرأ هذا المجلد.
--
--   mysql <db> < deploy/rollback/2026-12-30_age_classes.sql
--
-- يُشغَّل بعد إرجاع كود الـAPI إلى النسخة السابقة. فالنسخة الجديدة تعيد الحساب فوق ما يُرجعه:
-- الـhooks عند أي تعديل، والمهمة الليلية في 00:10.
--
-- ما يعيده:
--   - كل لاعبٍ في players_class_before_age_2026_12_30 إلى فئته فيها، أي فئته قبل أول حساب.
--   - من أُضيف بعد الترحيل ليس في النسخة، فتُنقل فئته الجديدة إلى أقرب قيمةٍ قديمة. هذا
--     تقريب: «الشباب» 17–20 تصير «تحت 18»، وبعضهم (18–20) كان «تحت 23».
-- ما لا يمسّه:
--   - أي عمودٍ آخر في players.
--   - الـENUM الموسّع، لأنه لا يضر الـAPI القديم.
--   - جدول النسخة يبقى، فيمكن تشغيل الرجوع مرةً أخرى، أو إعادة النشر لاحقاً من الفئات نفسها.
--
-- آمن الإعادة: المرة الثانية لا تجد ما تغيّره (تطبع أصفاراً).

-- النسخة تحفظ '' كما كان (docs/age-classes.md)، وإرجاعه بقواعد STRICT يُرفض. فالإرجاع
-- وحده بلا STRICT في هذه الجلسة، ثم تعود قواعدها كما كانت.
SET @saved_sql_mode := @@SESSION.sql_mode;
SET SESSION sql_mode := REPLACE(REPLACE(@@SESSION.sql_mode, 'STRICT_TRANS_TABLES', ''), 'STRICT_ALL_TABLES', '');

START TRANSACTION;

SELECT
    (SELECT COUNT(*) FROM players p JOIN players_class_before_age_2026_12_30 s ON s.id = p.id
      WHERE NOT (p.class <=> s.class)) AS to_restore_from_snapshot,
    (SELECT COUNT(*) FROM players p LEFT JOIN players_class_before_age_2026_12_30 s ON s.id = p.id
      WHERE s.id IS NULL AND p.class IN ('buds', 'cubs', 'juniors', 'youth', 'olympic')) AS added_after_to_map;

UPDATE players p
JOIN players_class_before_age_2026_12_30 s ON s.id = p.id
SET p.class = s.class
WHERE NOT (p.class <=> s.class);

UPDATE players p
LEFT JOIN players_class_before_age_2026_12_30 s ON s.id = p.id
SET p.class = CASE p.class
        WHEN 'buds'    THEN 'rookies'
        WHEN 'cubs'    THEN 'rookies'
        WHEN 'juniors' THEN 'rookies'
        WHEN 'youth'   THEN 'young'
        WHEN 'olympic' THEN 'secondDegree'
        ELSE p.class END
WHERE s.id IS NULL AND p.class IN ('buds', 'cubs', 'juniors', 'youth', 'olympic');

-- يجب أن يكونا صفراً.
SELECT
    (SELECT COUNT(*) FROM players p JOIN players_class_before_age_2026_12_30 s ON s.id = p.id
      WHERE NOT (p.class <=> s.class)) AS not_restored,
    (SELECT COUNT(*) FROM players WHERE class IN ('buds', 'cubs', 'juniors', 'youth', 'olympic')) AS new_values_left;

COMMIT;

SET SESSION sql_mode := @saved_sql_mode;
