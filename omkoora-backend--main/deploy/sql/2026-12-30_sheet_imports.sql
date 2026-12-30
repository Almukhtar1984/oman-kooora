-- سجلّ استيراد ملفات Excel (2026-12-30).
--
-- خلل قراءة التاريخ في ملف اللاعبين أفسد آلاف التواريخ من أغسطس إلى ديسمبر، ولم يبقَ الملف الأصلي ولا سجلٌّ
-- يقول أيّ لاعبٍ جاء من أيّ ملف، فبقي 7,256 تاريخاً فارغاً لا يُستعاد. من الآن:
--
-- sheet_imports         — استيرادٌ واحد: نوعه (لاعبون/أعضاء)، ناديه وفريقه، من رفعه، اسم الملف، أعداده، وقته.
--                         stored_file: الملف الأصلي في المجلد الخاص (private_uploads/files، برابطٍ موقّع
--                         للسوبر أدمن وللنادي وحده). يُحذف بعد 12 شهراً ويُكتب وقت حذفه في file_removed_at.
-- sheet_import_entries  — ما كتبه الاستيراد صفّاً صفّاً: لاعبٌ أو عضوٌ أُضيف، أو شخصٌ أو عضوٌ حُدّث ومعه ما كان
--                         قبله (changes JSON)، فيُعرف مصدر كل سجلّ ويُرجَع ما كتبه ملفٌّ خاطئ.
--
-- Additive only — no existing row changes, no backfill. Idempotent — safe to re-run.

CREATE TABLE IF NOT EXISTS sheet_imports (
    id               CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    kind             ENUM('players','members') NOT NULL,
    id_club          CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    id_team          CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    id_user          CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    file_name        VARCHAR(255) NULL,
    stored_file      VARCHAR(100) NULL,
    file_removed_at  DATETIME NULL,
    date_order       VARCHAR(3) NULL,
    rows_total       INT NOT NULL DEFAULT 0,
    created          INT NOT NULL DEFAULT 0,
    updated          INT NOT NULL DEFAULT 0,
    duplicates       INT NOT NULL DEFAULT 0,
    rejected         INT NOT NULL DEFAULT 0,
    warnings         INT NOT NULL DEFAULT 0,
    createdAt        DATETIME NOT NULL,
    updatedAt        DATETIME NOT NULL,
    PRIMARY KEY (id),
    KEY idx_sheet_imports_club (id_club, createdAt),
    KEY idx_sheet_imports_team (id_team, createdAt),
    KEY idx_sheet_imports_file (file_removed_at, createdAt)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sheet_import_entries (
    id           INT NOT NULL AUTO_INCREMENT,
    id_import    CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    entity_type  ENUM('player','person','member') NOT NULL,
    entity_id    CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    action       ENUM('created','updated') NOT NULL,
    line         INT NULL,
    changes      TEXT NULL,
    createdAt    DATETIME NOT NULL,
    PRIMARY KEY (id),
    KEY idx_sheet_import_entries_import (id_import),
    KEY idx_sheet_import_entries_entity (entity_type, entity_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
