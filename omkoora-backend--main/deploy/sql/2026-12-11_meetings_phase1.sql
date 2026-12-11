-- نظام الاجتماعات والمحاضر — المرحلة الأولى: الاجتماعات، وجدول الأعمال، والدعوات، والحضور
-- (وثيقة العميل «نظام إدارة الاجتماعات ومحاضرها وقراراتها»، 2026-12-10، الأقسام 2–6 و18).
--
-- meetings (أعمدة مضافة؛ الأعمدة القديمة subject/names_attending/description باقية كما هي)
--   reference / serial      — رقم الاجتماع التلقائي MTG-2026-0001، فريدٌ لكل نادٍ أو فريق
--   scope_key               — «club:<id>» أو «team:<id>»: صاحب الاجتماع، ومفتاح تفرّد الرقم.
--                             NULL للسجلات القديمة (قبل هذا النظام) فلا يمسّها الفهرس الفريد.
--   id_meeting_type         — نوع الاجتماع (meeting_types)
--   id_committee            — اللجنة، لاجتماع لجنة (اختياري)
--   meeting_date / start_time / end_time — بتوقيت مسقط، نصّاً بلا تحويل منطقة زمنية
--   location / mode / remote_link        — المكان، وحضوري / عن بُعد / مختلط
--   notes                   — الملاحظات (description القديم 500 حرف ويبقى للقديم)
--   status / status_reason  — مجدول / منعقد / مؤجل / ملغى؛ NULL للقديم (يُعرض «منعقد»)
--   invitations_sent_at / reminder_sent_at / id_user_created / id_user_updated
--
-- meeting_types          — أنواع الاجتماعات: خمسة افتراضية للمنصة (id_club NULL) وما يضيفه النادي
-- meeting_participants   — الرئيس والمقرر والمدعوون: من سجلات المنصة (إدارة النادي، أعضاء الفريق،
--                          الجهاز الفني، اللجان، الجمعية العمومية) لا أسماء تُكتب، وضيفٌ خارجي عند الحاجة.
--                          الرد على الدعوة والحضور الفعلي ووقت الحضور والانصراف لكل مشارك.
-- meeting_agenda_items   — بنود جدول الأعمال، مرتّبة، بشرحها ومناقشاتها
-- meeting_files          — مرفقات الاجتماع وبنوده، في مجلد خاص (private_uploads/meetings) لا في /images:
--                          تُنزَّل برابط موقّع قصير العمر لمن يملك الاطلاع وحده
-- meeting_counters       — آخر رقم لكل (نوع الرقم، صاحب الاجتماع، سنة)، يُزاد ذرّياً. kind يتّسع
--                          لأرقام المحاضر والقرارات في المرحلتين الثانية والثالثة.
-- meeting_audit_logs     — من فعل ماذا ومتى: إضافة، تعديل، حذف، دعوة، رد، حضور (القسم 18).
--                          entity_type يتّسع للمحضر والقرار لاحقاً.
--
-- Additive only — no existing row changes. Idempotent — safe to re-run.

-- ── meetings: أعمدة مضافة ──

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'meetings' AND COLUMN_NAME = 'reference');
SET @sql := IF(@has_col = 0, 'ALTER TABLE meetings ADD COLUMN reference VARCHAR(20) NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'meetings' AND COLUMN_NAME = 'serial');
SET @sql := IF(@has_col = 0, 'ALTER TABLE meetings ADD COLUMN serial INT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'meetings' AND COLUMN_NAME = 'scope_key');
SET @sql := IF(@has_col = 0, 'ALTER TABLE meetings ADD COLUMN scope_key VARCHAR(45) NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'meetings' AND COLUMN_NAME = 'id_meeting_type');
SET @sql := IF(@has_col = 0, 'ALTER TABLE meetings ADD COLUMN id_meeting_type CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'meetings' AND COLUMN_NAME = 'id_committee');
SET @sql := IF(@has_col = 0, 'ALTER TABLE meetings ADD COLUMN id_committee CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'meetings' AND COLUMN_NAME = 'meeting_date');
SET @sql := IF(@has_col = 0, 'ALTER TABLE meetings ADD COLUMN meeting_date DATE NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'meetings' AND COLUMN_NAME = 'start_time');
SET @sql := IF(@has_col = 0, 'ALTER TABLE meetings ADD COLUMN start_time TIME NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'meetings' AND COLUMN_NAME = 'end_time');
SET @sql := IF(@has_col = 0, 'ALTER TABLE meetings ADD COLUMN end_time TIME NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'meetings' AND COLUMN_NAME = 'location');
SET @sql := IF(@has_col = 0, 'ALTER TABLE meetings ADD COLUMN location VARCHAR(255) NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'meetings' AND COLUMN_NAME = 'mode');
SET @sql := IF(@has_col = 0, 'ALTER TABLE meetings ADD COLUMN mode ENUM(''in_person'',''remote'',''hybrid'') NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'meetings' AND COLUMN_NAME = 'remote_link');
SET @sql := IF(@has_col = 0, 'ALTER TABLE meetings ADD COLUMN remote_link VARCHAR(500) NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'meetings' AND COLUMN_NAME = 'notes');
SET @sql := IF(@has_col = 0, 'ALTER TABLE meetings ADD COLUMN notes TEXT NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'meetings' AND COLUMN_NAME = 'status');
SET @sql := IF(@has_col = 0, 'ALTER TABLE meetings ADD COLUMN status ENUM(''scheduled'',''held'',''postponed'',''cancelled'') NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'meetings' AND COLUMN_NAME = 'status_reason');
SET @sql := IF(@has_col = 0, 'ALTER TABLE meetings ADD COLUMN status_reason VARCHAR(255) NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'meetings' AND COLUMN_NAME = 'invitations_sent_at');
SET @sql := IF(@has_col = 0, 'ALTER TABLE meetings ADD COLUMN invitations_sent_at DATETIME NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'meetings' AND COLUMN_NAME = 'reminder_sent_at');
SET @sql := IF(@has_col = 0, 'ALTER TABLE meetings ADD COLUMN reminder_sent_at DATETIME NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'meetings' AND COLUMN_NAME = 'id_user_created');
SET @sql := IF(@has_col = 0, 'ALTER TABLE meetings ADD COLUMN id_user_created CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'meetings' AND COLUMN_NAME = 'id_user_updated');
SET @sql := IF(@has_col = 0, 'ALTER TABLE meetings ADD COLUMN id_user_updated CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL', 'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- رقمٌ واحد لكل اجتماع عند صاحبه: لا يتكرّر ولو أُنشئ اجتماعان في اللحظة نفسها.
-- السجلات القديمة scope_key = NULL فلا يشملها القيد.
SET @has_idx := (SELECT COUNT(*) FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'meetings' AND INDEX_NAME = 'uq_meetings_scope_reference');
SET @sql := IF(@has_idx = 0,
    'ALTER TABLE meetings ADD UNIQUE INDEX uq_meetings_scope_reference (scope_key, reference)',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- قائمة الاجتماعات والقادمة منها: صاحب الاجتماع ثم التاريخ.
SET @has_idx := (SELECT COUNT(*) FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'meetings' AND INDEX_NAME = 'idx_meetings_scope_date');
SET @sql := IF(@has_idx = 0,
    'ALTER TABLE meetings ADD INDEX idx_meetings_scope_date (scope_key, meeting_date)',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ── أنواع الاجتماعات ──

CREATE TABLE IF NOT EXISTS meeting_types (
    id          CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    -- NULL: نوعٌ افتراضي للمنصة يراه كل نادٍ. وإلا نوعٌ أضافه هذا النادي (وفرقه تراه).
    id_club     CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    -- للأنواع الافتراضية: مفتاحٌ ثابت تقرأ به التقارير لاحقاً (مجلس الإدارة، اللجان).
    code        VARCHAR(30) NULL,
    name        VARCHAR(100) NOT NULL,
    sort_order  INT NOT NULL DEFAULT 0,
    is_active   TINYINT(1) NOT NULL DEFAULT 1,
    createdAt   DATETIME NOT NULL,
    updatedAt   DATETIME NOT NULL,
    deletedAt   DATETIME NULL,
    PRIMARY KEY (id),
    KEY idx_meeting_types_club (id_club)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO meeting_types (id, id_club, code, name, sort_order, is_active, createdAt, updatedAt) VALUES
    ('a1000000-0000-4000-8000-000000000001', NULL, 'board',            'اجتماع مجلس الإدارة',     1, 1, NOW(), NOW()),
    ('a1000000-0000-4000-8000-000000000002', NULL, 'general_assembly', 'اجتماع الجمعية العمومية', 2, 1, NOW(), NOW()),
    ('a1000000-0000-4000-8000-000000000003', NULL, 'committee',        'اجتماع لجنة',             3, 1, NOW(), NOW()),
    ('a1000000-0000-4000-8000-000000000004', NULL, 'administrative',   'اجتماع إداري',            4, 1, NOW(), NOW()),
    ('a1000000-0000-4000-8000-000000000005', NULL, 'other',            'اجتماع آخر',              5, 1, NOW(), NOW());

-- ── المشاركون: الرئيس والمقرر والمدعوون ──

CREATE TABLE IF NOT EXISTS meeting_participants (
    id                  CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_meeting          CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    role                ENUM('chair','secretary','member','guest') NOT NULL DEFAULT 'member',
    -- من أين جاء: club_management، member، technical، committee_member، assembly، guest.
    source              VARCHAR(30) NOT NULL,
    source_id           CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    -- الشخص في المنصة، وحسابه إن كان له حساب: به يُبلَّغ ويردّ على الدعوة بنفسه.
    id_person           CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    id_user             CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    -- الاسم والصفة كما كانا يوم الدعوة: المحضر يبقى صحيحاً وإن تغيّر السجل بعده.
    name                VARCHAR(150) NOT NULL,
    title               VARCHAR(100) NULL,
    sort_order          INT NOT NULL DEFAULT 0,
    invited_at          DATETIME NULL,
    response            ENUM('pending','accepted','declined') NOT NULL DEFAULT 'pending',
    response_note       VARCHAR(255) NULL,
    responded_at        DATETIME NULL,
    id_user_responded   CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    attendance          ENUM('present','absent','excused') NULL,
    check_in            TIME NULL,
    check_out           TIME NULL,
    attendance_note     VARCHAR(255) NULL,
    attendance_at       DATETIME NULL,
    id_user_attendance  CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    createdAt           DATETIME NOT NULL,
    updatedAt           DATETIME NOT NULL,
    PRIMARY KEY (id),
    KEY idx_meeting_participants_meeting (id_meeting),
    KEY idx_meeting_participants_person (id_person),
    KEY idx_meeting_participants_user (id_user)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── جدول الأعمال ──

CREATE TABLE IF NOT EXISTS meeting_agenda_items (
    id               CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_meeting       CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    sort_order       INT NOT NULL DEFAULT 0,
    title            VARCHAR(255) NOT NULL,
    description      TEXT NULL,
    discussion       TEXT NULL,
    id_user_created  CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    id_user_updated  CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    createdAt        DATETIME NOT NULL,
    updatedAt        DATETIME NOT NULL,
    deletedAt        DATETIME NULL,
    PRIMARY KEY (id),
    KEY idx_meeting_agenda_meeting (id_meeting, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── المرفقات المحمية ──

CREATE TABLE IF NOT EXISTS meeting_files (
    id               CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_meeting       CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    -- NULL: مرفقٌ للاجتماع كله. وإلا مرفق بندٍ من جدول الأعمال.
    id_agenda_item   CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    -- اسم الملف في المجلد الخاص: UUID.ext نكتبه نحن، لا اسم المستخدم.
    file_name        VARCHAR(60) NOT NULL,
    label            VARCHAR(150) NULL,
    mime             VARCHAR(100) NULL,
    size_bytes       INT NULL,
    id_user          CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    createdAt        DATETIME NOT NULL,
    updatedAt        DATETIME NOT NULL,
    deletedAt        DATETIME NULL,
    PRIMARY KEY (id),
    KEY idx_meeting_files_meeting (id_meeting),
    KEY idx_meeting_files_agenda (id_agenda_item)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── عدّاد الأرقام ──

CREATE TABLE IF NOT EXISTS meeting_counters (
    -- meeting اليوم؛ minutes وdecision في المرحلتين الثانية والثالثة.
    kind         VARCHAR(20) NOT NULL,
    scope_key    VARCHAR(45) NOT NULL,
    year         INT NOT NULL,
    last_number  INT NOT NULL DEFAULT 0,
    PRIMARY KEY (kind, scope_key, year)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── سجل العمليات ──

CREATE TABLE IF NOT EXISTS meeting_audit_logs (
    id           CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_meeting   CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    scope_key    VARCHAR(45) NULL,
    -- meeting، participant، agenda_item، file، meeting_type (والمحضر والقرار لاحقاً).
    entity_type  VARCHAR(30) NOT NULL,
    entity_id    CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    action       VARCHAR(40) NOT NULL,
    summary      VARCHAR(255) NULL,
    details      TEXT NULL,
    id_user      CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    user_name    VARCHAR(150) NULL,
    createdAt    DATETIME NOT NULL,
    PRIMARY KEY (id),
    KEY idx_meeting_audit_meeting (id_meeting, createdAt),
    KEY idx_meeting_audit_scope (scope_key, createdAt)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
