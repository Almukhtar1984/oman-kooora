-- الختم الرسمي على المحضر المعتمد (العميل، 2026-12-20: التوقيع الإلكتروني «والختم» على
-- المحاضر، كما في المراسلات).
--
-- meeting_minutes_signatures.id_stamp_asset — ختم الجهة صاحبة الاجتماع (signature_assets.id):
--                               النادي لاجتماعات النادي، والفريق لاجتماعات الفريق. يوضع بجانب
--                               توقيع رئيس الاجتماع — معتمِد المحضر — حين يوقّع وهو مخوَّلٌ الختمَ
--                               فيها. ختمٌ واحد للنسخة؛ وغيره من الموقّعين بلا ختم.
--                               يُثبَّت ساعة التوقيع: استبدال الختم بعده (حذفٌ ليّن) لا يغيّر
--                               محضراً وُقّع. NULL: توقيعٌ بلا ختم، وكل ما وُقّع قبل هذا الترحيل.
--
-- Additive only — no row changes, no backfill. Idempotent — safe to re-run.

SET @has_stamp := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'meeting_minutes_signatures' AND COLUMN_NAME = 'id_stamp_asset');
SET @sql := IF(@has_stamp = 0,
    'ALTER TABLE meeting_minutes_signatures ADD COLUMN id_stamp_asset CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL AFTER id_signature_asset',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
