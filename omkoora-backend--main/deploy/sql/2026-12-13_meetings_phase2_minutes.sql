-- نظام الاجتماعات والمحاضر — المرحلة الثانية: المحضر، ودورة اعتماده، ونسخه، وتوقيعاته
-- (وثيقة العميل «نظام إدارة الاجتماعات ومحاضرها وقراراتها»، الأقسام 7 و10 و11 و13).
--
-- meeting_minutes             — محضرٌ واحد لكل اجتماع منعقد: نسخة العمل وحالتها.
--                               status: مسودة ← بانتظار المراجعة ← بانتظار الاعتماد ← معتمد.
--                               revision يزيد مع كل حفظ: من حفظ على نسخةٍ قديمة يُرفض، فلا
--                               يضيع ما كتبه غيره. version رقم النسخة التي يُعمل عليها.
-- meeting_minutes_versions    — النسخة المعتمدة كما اعتُمدت (snapshot كامل وبصمته): لا تُعدَّل
--                               ولا تُحذف. إعادة الفتح تُصدر نسخةً تالية وتُبقي هذه.
-- meeting_minutes_signatures  — توقيعات نسخةٍ معتمدة. method/provider_ref للتكامل لاحقاً مع
--                               خدمة توقيعٍ إلكتروني معتمدة؛ والتوقيع هنا داخليٌّ برمز التوقيع.
-- meeting_minutes_notes       — ملاحظات المراجعة، وأسباب الإعادة وإعادة الفتح.
-- meeting_type_settings       — من يوقّع محضر كل نوع اجتماع، لكل نادٍ.
--
-- Additive only — no existing table changes. Idempotent — safe to re-run.

CREATE TABLE IF NOT EXISTS meeting_minutes (
    id                  CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_meeting          CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    -- صاحب الاجتماع، كما في meetings.scope_key — به يتفرّد رقم المحضر MIN-2026-0001.
    scope_key           VARCHAR(45) NOT NULL,
    reference           VARCHAR(20) NOT NULL,
    serial              INT NOT NULL,
    status              ENUM('draft','review','approval','approved') NOT NULL DEFAULT 'draft',
    version             INT NOT NULL DEFAULT 1,
    revision            INT NOT NULL DEFAULT 0,
    body_html           MEDIUMTEXT NULL,
    closing_notes       TEXT NULL,
    ended_at            TIME NULL,
    id_user_author      CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    author_name         VARCHAR(150) NULL,
    submitted_at        DATETIME NULL,
    submitter_name      VARCHAR(150) NULL,
    reviewed_at         DATETIME NULL,
    reviewer_name       VARCHAR(150) NULL,
    id_user_reviewed    CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    approved_at         DATETIME NULL,
    approver_name       VARCHAR(150) NULL,
    id_user_approved    CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    reopen_reason       VARCHAR(500) NULL,
    id_user_updated     CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    createdAt           DATETIME NOT NULL,
    updatedAt           DATETIME NOT NULL,
    deletedAt           DATETIME NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_meeting_minutes_meeting (id_meeting),
    UNIQUE KEY uq_meeting_minutes_reference (scope_key, reference),
    KEY idx_meeting_minutes_status (scope_key, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS meeting_minutes_versions (
    id                  CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_minutes          CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_meeting          CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    version             INT NOT NULL,
    -- المحضر كاملاً كما اعتُمد (JSON): الحضور وجدول الأعمال والنص والمرفقات ومن يوقّع.
    snapshot            LONGTEXT NOT NULL,
    content_hash        CHAR(64) NOT NULL,
    change_reason       VARCHAR(500) NULL,
    -- ما اختلف عن النسخة السابقة (JSON) — null للنسخة الأولى.
    changes             TEXT NULL,
    -- معرّفات الموقّعين (meeting_participants.id) مفصولةً بفواصل: من ينتظره التوقيع يُعرف بلا
    -- قراءة المحضر كله.
    signer_ids          TEXT NULL,
    id_user_approved    CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    approver_name       VARCHAR(150) NULL,
    approved_at         DATETIME NOT NULL,
    createdAt           DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_meeting_minutes_version (id_minutes, version),
    KEY idx_meeting_minutes_versions_meeting (id_meeting)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS meeting_minutes_signatures (
    id                  CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_version          CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_participant      CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_user             CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    signer_name         VARCHAR(150) NULL,
    signer_title        VARCHAR(100) NULL,
    role                VARCHAR(20) NULL,
    -- صورة التوقيع إن كانت له صورة؛ وبلا صورة يُكتب «وُقّع داخل المنصة» باسمه ووقته.
    id_signature_asset  CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    content_hash        CHAR(64) NOT NULL,
    method              VARCHAR(30) NOT NULL DEFAULT 'internal_pin',
    provider_ref        VARCHAR(255) NULL,
    signed_at           DATETIME NOT NULL,
    createdAt           DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_meeting_minutes_signature (id_version, id_participant)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS meeting_minutes_notes (
    id                  CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_minutes          CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    version             INT NOT NULL,
    kind                ENUM('comment','return','reopen') NOT NULL DEFAULT 'comment',
    body                TEXT NOT NULL,
    id_user             CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    user_name           VARCHAR(150) NULL,
    createdAt           DATETIME NOT NULL,
    PRIMARY KEY (id),
    KEY idx_meeting_minutes_notes (id_minutes, createdAt)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS meeting_type_settings (
    id_club             CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_meeting_type     CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    -- chair,secretary,members — غياب السطر: الرئيس والمقرر.
    minutes_signers     VARCHAR(60) NOT NULL DEFAULT 'chair,secretary',
    id_user_updated     CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    createdAt           DATETIME NOT NULL,
    updatedAt           DATETIME NOT NULL,
    PRIMARY KEY (id_club, id_meeting_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
