-- أقسام النادي: ما يظهر للنادي وفرقه يقرّره السوبر أدمن (2026-12-02).
--
-- clubs.disabled_modules — قائمة JSON بالأقسام المُطفأة لهذا النادي
-- (teams, members, messages, meetings, news, forms, finance, competitions).
-- NULL يعني كل الأقسام: الأندية الحالية لا يتغيّر لها شيء.
--
-- Additive only — no row changes. Idempotent — safe to re-run.

SET @has_modules := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'clubs' AND COLUMN_NAME = 'disabled_modules');
SET @sql := IF(@has_modules = 0,
    'ALTER TABLE clubs ADD COLUMN disabled_modules TEXT NULL',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
