-- رقم العضوية التلقائي: تسلسلي، لا يتكرر داخل النادي، ولا يتغيّر، ولا يُعاد استخدامه
-- (العميل، 2026-12-13: «إنشاء رقم عضوية تسلسلي تلقائي لكل عضو»).
--
-- membership_counters            — آخر رقم عضوية أُعطي في كل نادٍ. يُزاد ذرّياً ولا ينقص أبداً،
--                                  فرقم العضو المحذوف لا يعود لغيره.
-- membership_number_backfill     — من مسّه هذا الترحيل، وما كان عليه قبله (للرجوع عند الحاجة).
-- assemblies.(id_club, membership_number) — فهرس فريد: الحارس الثاني على عدم التكرار.
--                                  يشمل المحذوفين (الحذف ليّن)، فرقمهم محجوز لهم.
--
-- ما يفعله بالأعضاء الموجودين، بقرار مدير المنصة (2026-12-13):
--   1. من له رقم لا يُمسّ رقمه.
--   2. من أضافه فريقه بلا ربط بالنادي يُربط بنادي فريقه — إلا من له سجلّ آخر في النادي
--      نفسه بالرقم المدني نفسه، فيأخذ سجلّه الثاني رقم سجلّه الأول ولا يُربط (شخص واحد برقم واحد).
--   3. من لا رقم له يأخذ التالي بعد أعلى رقم في ناديه، بترتيب تاريخ الانتساب ثم التسجيل.
--   4. من ينتظر اعتماد النادي أو رُفض لا رقم له: يأخذه يوم اعتماده.
--
-- Idempotent — safe to re-run: every step skips what is already numbered or linked.
-- الرجوع: deploy/rollback/2026-12-15_membership_numbers.sql (يدويّ، لا يُشغَّل مع النشر).

CREATE TABLE IF NOT EXISTS membership_counters (
    id_club     CHAR(36) CHARACTER SET utf8mb3 COLLATE utf8mb3_bin NOT NULL PRIMARY KEY,
    last_number INT UNSIGNED NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS membership_number_backfill (
    id_assembly CHAR(36) CHARACTER SET utf8mb3 COLLATE utf8mb3_bin NOT NULL PRIMARY KEY,
    action      VARCHAR(20) NOT NULL,
    old_id_club CHAR(36) CHARACTER SET utf8mb3 COLLATE utf8mb3_bin NULL,
    old_number  VARCHAR(50) NULL,
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ── الفهرس الفريد أولاً، قبل أن يُمسّ أي صف ──
-- لو كان في نادٍ رقمان متطابقان لتوقّف الترحيل هنا ولم يتغيّر عضو واحد؛ ولو جاء
-- آخراً لفشل بعد أن ثبتت المعاملة. وخانةٌ فارغة ليست رقماً، فلا تُعدّ تكراراً.
UPDATE assemblies SET membership_number = NULL WHERE TRIM(membership_number) = '';

SET @has_idx := (SELECT COUNT(*) FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'assemblies' AND INDEX_NAME = 'uq_assemblies_club_number');
SET @sql := IF(@has_idx = 0,
    'ALTER TABLE assemblies ADD UNIQUE INDEX uq_assemblies_club_number (id_club, membership_number)',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

START TRANSACTION;

-- ── من أضافه فريقه بلا نادٍ: سجلّه الأول في النادي، إن وُجد ──
DROP TEMPORARY TABLE IF EXISTS tmp_team_only;
CREATE TEMPORARY TABLE tmp_team_only AS
SELECT ranked.id, ranked.club, ranked.first_id
FROM (
    SELECT a.id,
           a.id_club,
           COALESCE(a.id_club, t.id_club) AS club,
           FIRST_VALUE(a.id) OVER (
               PARTITION BY COALESCE(a.id_club, t.id_club), COALESCE(NULLIF(TRIM(a.card_number), ''), a.id)
               ORDER BY (a.id_club IS NULL), a.createdAt, a.id
           ) AS first_id
    FROM assemblies a
    LEFT JOIN teams t ON t.id = a.id_team AND t.deletedAt IS NULL
    WHERE a.deletedAt IS NULL AND COALESCE(a.id_club, t.id_club) IS NOT NULL
) AS ranked
WHERE ranked.id_club IS NULL;

INSERT IGNORE INTO membership_number_backfill (id_assembly, action, old_id_club, old_number)
SELECT a.id, 'linked', a.id_club, a.membership_number
FROM assemblies a JOIN tmp_team_only o ON o.id = a.id
WHERE o.id = o.first_id;

UPDATE assemblies a JOIN tmp_team_only o ON o.id = a.id
SET a.id_club = o.club
WHERE o.id = o.first_id;

-- ── العدّاد يبدأ من أعلى رقم في النادي ──
INSERT INTO membership_counters (id_club, last_number)
SELECT c.id, COALESCE(MAX(CASE WHEN a.membership_number REGEXP '^[0-9]{1,9}$'
                               THEN CAST(a.membership_number AS UNSIGNED) END), 0)
FROM clubs c LEFT JOIN assemblies a ON a.id_club = c.id
GROUP BY c.id
ON DUPLICATE KEY UPDATE last_number = GREATEST(last_number, VALUES(last_number));

-- ── ترقيم من لا رقم له ──
DROP TEMPORARY TABLE IF EXISTS tmp_unnumbered;
CREATE TEMPORARY TABLE tmp_unnumbered (
    id         CHAR(36) CHARACTER SET utf8mb3 COLLATE utf8mb3_bin NOT NULL PRIMARY KEY,
    id_club    CHAR(36) CHARACTER SET utf8mb3 COLLATE utf8mb3_bin NOT NULL,
    new_number INT UNSIGNED NOT NULL
) ENGINE=InnoDB;

INSERT INTO tmp_unnumbered (id, id_club, new_number)
SELECT a.id, a.id_club,
       c.last_number + ROW_NUMBER() OVER (
           PARTITION BY a.id_club
           ORDER BY COALESCE(a.membership_date, DATE(a.createdAt)), a.createdAt,
                    a.first_name, a.second_name, a.third_name, a.tribe, a.id
       )
FROM assemblies a JOIN membership_counters c ON c.id_club = a.id_club
WHERE a.deletedAt IS NULL
  AND (a.membership_number IS NULL OR TRIM(a.membership_number) = '')
  AND (a.status IS NULL OR a.status = 'accepted');

INSERT IGNORE INTO membership_number_backfill (id_assembly, action, old_id_club, old_number)
SELECT a.id, 'numbered', a.id_club, a.membership_number
FROM assemblies a JOIN tmp_unnumbered n ON n.id = a.id;

UPDATE assemblies a JOIN tmp_unnumbered n ON n.id = a.id
SET a.membership_number = CAST(n.new_number AS CHAR);

UPDATE membership_counters c
JOIN (SELECT id_club, MAX(new_number) AS top FROM tmp_unnumbered GROUP BY id_club) n ON n.id_club = c.id_club
SET c.last_number = GREATEST(c.last_number, n.top);

-- ── السجلّ الثاني للشخص نفسه يحمل رقم سجلّه الأول ──
INSERT IGNORE INTO membership_number_backfill (id_assembly, action, old_id_club, old_number)
SELECT a.id, 'same_person', a.id_club, a.membership_number
FROM assemblies a JOIN tmp_team_only o ON o.id = a.id
WHERE o.id <> o.first_id AND a.membership_number IS NULL;

UPDATE assemblies a
JOIN tmp_team_only o ON o.id = a.id
JOIN assemblies f ON f.id = o.first_id
SET a.membership_number = f.membership_number
WHERE o.id <> o.first_id AND a.membership_number IS NULL;

COMMIT;

DROP TEMPORARY TABLE IF EXISTS tmp_team_only;
DROP TEMPORARY TABLE IF EXISTS tmp_unnumbered;
