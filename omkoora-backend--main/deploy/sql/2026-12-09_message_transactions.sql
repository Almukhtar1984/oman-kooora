-- نظام المراسلات: رقم المعاملة، وحالتها، والقراءة، والمسودة، والرد (العميل، 2026-12-08).
--
-- العميل: «إنشاء رقم معاملة تلقائي عند تسجيل أي مراسلة»، وحالة المعاملة
-- «مكتملة / قيد الانتظار / مؤرشفة / الإجراءات اللازمة»، والرسائل الجديدة في
-- «الطلبات»، والمعاينة و«حفظ كمسودة» قبل الإرسال.
--
-- messages.reference           — رقم المعاملة MSG-2026-000123. ليس فريداً: صفوف الإرسال
--                                الواحد لعدة فرق ورُدودها تحمله معاً. NULL للمسودة ولما
--                                سبق النظام (لا يُعدّ في «الطلبات»).
-- messages.is_draft            — مسودة لم تُرسل، لا يراها المستقبِل. 0 لكل ما سبق.
-- messages.draft_receivers     — فرق المسودة حين يختار النادي عدة فرق (JSON).
-- messages.id_parent_message   — الرسالة التي يُرَدّ عليها.
-- messages.id_user_sender      — حساب من كتبها، يُعرض اسمه ويُبحث به. NULL لما سبق.
-- messages.sender_archived_at  — المُرسِل أرشف نسخته من صادره.
--
-- message_receipts             — لكل مستقبِلٍ إيصاله: متى قرأ، وحالة المعاملة عنده.
--                                «جميع الفرق» صفٌّ واحد يصل كل فرق النادي، فلا تكفي
--                                أعمدةٌ على الرسالة. يُكتب الإيصال حين يفتح المستقبِل
--                                الرسالة أو يغيّر حالتها؛ غيابه = لم تُقرأ، قيد الانتظار.
-- message_counters             — آخر رقم معاملة لكل سنة، يُزاد ذرّياً عند الإرسال.
--
-- Additive only — no existing row changes. Idempotent — safe to re-run.

-- ── messages: أعمدة مضافة ──

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'messages' AND COLUMN_NAME = 'reference');
SET @sql := IF(@has_col = 0,
    'ALTER TABLE messages ADD COLUMN reference VARCHAR(20) NULL',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'messages' AND COLUMN_NAME = 'is_draft');
SET @sql := IF(@has_col = 0,
    'ALTER TABLE messages ADD COLUMN is_draft TINYINT(1) NOT NULL DEFAULT 0',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'messages' AND COLUMN_NAME = 'draft_receivers');
SET @sql := IF(@has_col = 0,
    'ALTER TABLE messages ADD COLUMN draft_receivers TEXT NULL',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'messages' AND COLUMN_NAME = 'id_parent_message');
SET @sql := IF(@has_col = 0,
    'ALTER TABLE messages ADD COLUMN id_parent_message CHAR(36) NULL',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'messages' AND COLUMN_NAME = 'id_user_sender');
SET @sql := IF(@has_col = 0,
    'ALTER TABLE messages ADD COLUMN id_user_sender CHAR(36) NULL',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'messages' AND COLUMN_NAME = 'sender_archived_at');
SET @sql := IF(@has_col = 0,
    'ALTER TABLE messages ADD COLUMN sender_archived_at DATETIME NULL',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- البحث برقم المعاملة وسلسلة الردود.
SET @has_idx := (SELECT COUNT(*) FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'messages' AND INDEX_NAME = 'idx_messages_reference');
SET @sql := IF(@has_idx = 0,
    'ALTER TABLE messages ADD INDEX idx_messages_reference (reference)',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_idx := (SELECT COUNT(*) FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'messages' AND INDEX_NAME = 'idx_messages_parent');
SET @sql := IF(@has_idx = 0,
    'ALTER TABLE messages ADD INDEX idx_messages_parent (id_parent_message)',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ── إيصالات المستقبِلين ──

CREATE TABLE IF NOT EXISTS message_receipts (
    id             CHAR(36) NOT NULL,
    id_message     CHAR(36) NOT NULL,
    receiver_type  ENUM('team','club') NOT NULL,
    receiver_id    CHAR(36) NOT NULL,
    status         ENUM('pending','action_required','completed','archived') NOT NULL DEFAULT 'pending',
    read_at        DATETIME NULL,
    -- من غيّر الحالة آخر مرة.
    id_user        CHAR(36) NULL,
    createdAt      DATETIME NOT NULL,
    updatedAt      DATETIME NOT NULL,
    PRIMARY KEY (id),
    -- مستقبِلٌ واحد، إيصالٌ واحد لكل رسالة.
    UNIQUE KEY uq_message_receipt_receiver (id_message, receiver_type, receiver_id),
    KEY idx_message_receipts_receiver (receiver_type, receiver_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── عدّاد أرقام المعاملات ──

CREATE TABLE IF NOT EXISTS message_counters (
    year         INT NOT NULL,
    last_number  INT NOT NULL DEFAULT 0,
    PRIMARY KEY (year)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
