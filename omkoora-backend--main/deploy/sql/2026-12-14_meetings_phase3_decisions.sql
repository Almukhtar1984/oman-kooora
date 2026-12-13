-- نظام الاجتماعات والمحاضر — المرحلة الثالثة: القرارات والتوصيات، ومتابعة تنفيذها، وربطها بالمراسلات
-- (وثيقة العميل «نظام إدارة الاجتماعات ومحاضرها وقراراتها»، الأقسام 8 و9 و14 و15 و17).
--
-- meeting_decisions           — لكل قرارٍ أو توصية سجلٌّ ورقمٌ DEC-2026-0001 فريدٌ لكل نادٍ أو فريق،
--                               مرتبطٌ باجتماعه (ومحضرُ الاجتماع واحد) وببند جدول الأعمال.
--                               issued_at: يوم اعتُمد محضره — قبله مسودةٌ لا يراها المسؤول.
--                               issued_text: النص كما اعتُمد؛ يبقى هو المعروض إن أُعيد فتح المحضر.
--                               «متأخر» لا يُخزَّن: يُحسب من due_date فيظهر في يومه بلا مهمّةٍ ليلية.
-- meeting_decision_updates    — ما جرى في التنفيذ: تحديث، وتكليف، وطلب إغلاق، واعتماده، وإلغاء.
--                               لا تُعدَّل ولا تُحذف.
-- meeting_files.id_decision / id_decision_update — مرفقات القرار، ومستندات الإنجاز مع تحديثها.
-- messages.id_meeting_decision — المعاملة التي حُوِّل إليها القرار.
--
-- Additive only — existing rows are untouched. Idempotent — safe to re-run.

CREATE TABLE IF NOT EXISTS meeting_decisions (
    id                      CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_meeting              CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_agenda_item          CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    -- صاحب الاجتماع، كما في meetings.scope_key.
    scope_key               VARCHAR(45) NOT NULL,
    reference               VARCHAR(20) NOT NULL,
    serial                  INT NOT NULL,
    sort_order              INT NOT NULL DEFAULT 0,
    kind                    ENUM('decision','recommendation') NOT NULL DEFAULT 'decision',
    text                    TEXT NOT NULL,
    issued_text             TEXT NULL,
    priority                ENUM('urgent','medium','normal') NOT NULL DEFAULT 'normal',
    -- المسؤول عن التنفيذ: من سجلات المنصة كما في meeting_participants، والاسم كما كان يوم التكليف.
    responsible_source      VARCHAR(30) NULL,
    responsible_source_id   CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    id_person_responsible   CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    id_user_responsible     CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    responsible_name        VARCHAR(150) NULL,
    responsible_title       VARCHAR(100) NULL,
    assigned_at             DATETIME NULL,
    due_date                DATE NULL,
    status                  ENUM('new','in_progress','completed','cancelled') NOT NULL DEFAULT 'new',
    progress                TINYINT UNSIGNED NULL,
    issued_at               DATETIME NULL,
    -- قال المسؤول «تم التنفيذ» وينتظر اعتماد الإغلاق.
    closure_requested_at    DATETIME NULL,
    closure_requester_name  VARCHAR(150) NULL,
    closed_at               DATETIME NULL,
    closer_name             VARCHAR(150) NULL,
    id_user_closed          CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    last_activity_at        DATETIME NULL,
    due_reminder_sent_at    DATETIME NULL,
    late_notice_sent_at     DATETIME NULL,
    id_user_created         CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    id_user_updated         CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    createdAt               DATETIME NOT NULL,
    updatedAt               DATETIME NOT NULL,
    deletedAt               DATETIME NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_meeting_decisions_reference (scope_key, reference),
    KEY idx_meeting_decisions_meeting (id_meeting),
    KEY idx_meeting_decisions_person (id_person_responsible),
    KEY idx_meeting_decisions_user (id_user_responsible),
    KEY idx_meeting_decisions_due (status, due_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS meeting_decision_updates (
    id              CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_decision     CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    kind            ENUM('progress','done','assign','close','return','cancel','reactivate') NOT NULL,
    status          ENUM('new','in_progress','completed','cancelled') NOT NULL,
    progress        TINYINT UNSIGNED NULL,
    note            TEXT NULL,
    id_user         CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    user_name       VARCHAR(150) NULL,
    createdAt       DATETIME NOT NULL,
    PRIMARY KEY (id),
    KEY idx_meeting_decision_updates (id_decision, createdAt)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── مرفقات القرار ومستندات الإنجاز: في المجلد الخاص نفسه ──

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'meeting_files' AND COLUMN_NAME = 'id_decision');
SET @sql := IF(@has_col = 0, 'ALTER TABLE meeting_files ADD COLUMN id_decision CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'meeting_files' AND COLUMN_NAME = 'id_decision_update');
SET @sql := IF(@has_col = 0, 'ALTER TABLE meeting_files ADD COLUMN id_decision_update CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_idx := (SELECT COUNT(*) FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'meeting_files' AND INDEX_NAME = 'idx_meeting_files_decision');
SET @sql := IF(@has_idx = 0, 'ALTER TABLE meeting_files ADD INDEX idx_meeting_files_decision (id_decision)', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ── المعاملة المرتبطة بقرار ──

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'messages' AND COLUMN_NAME = 'id_meeting_decision');
SET @sql := IF(@has_col = 0, 'ALTER TABLE messages ADD COLUMN id_meeting_decision CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_idx := (SELECT COUNT(*) FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'messages' AND INDEX_NAME = 'idx_messages_meeting_decision');
SET @sql := IF(@has_idx = 0, 'ALTER TABLE messages ADD INDEX idx_messages_meeting_decision (id_meeting_decision)', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
