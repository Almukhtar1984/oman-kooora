-- إرسال محضر الفريق إلى ناديه (طلب العميل 2026-12-13).
--
-- meeting_minutes_submissions — سطرٌ لكل نسخةٍ معتمدة أرسلها الفريق إلى ناديه، وما فعله
--                               النادي بها: أُرسل ← استُلم ← رُوجع ← اعتُمد أو أُعيد.
--                               النادي يقرأ النسخة المثبّتة (id_version) وحدها: لا الاجتماع
--                               ولا المسودة. superseded: وصلت نسخةٌ أحدث قبل أن يقرّر فيها.
--                               اسم الفريق والعنوان والتاريخ كما كانت يوم الإرسال.
--
-- Additive only — no existing table changes. Idempotent — safe to re-run.

CREATE TABLE IF NOT EXISTS meeting_minutes_submissions (
    id                  CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_minutes          CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_version          CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_meeting          CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_team             CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    -- النادي المرتبط بالفريق يوم الإرسال: هو وحده من يراه.
    id_club             CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    version             INT NOT NULL,
    reference           VARCHAR(20) NOT NULL,
    team_name           VARCHAR(255) NULL,
    subject             VARCHAR(255) NULL,
    type_name           VARCHAR(150) NULL,
    meeting_date        DATE NULL,
    status              ENUM('sent','received','reviewed','approved','returned','superseded') NOT NULL DEFAULT 'sent',
    sent_at             DATETIME NOT NULL,
    sender_name         VARCHAR(150) NULL,
    id_user_sent        CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    received_at         DATETIME NULL,
    receiver_name       VARCHAR(150) NULL,
    id_user_received    CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    reviewed_at         DATETIME NULL,
    reviewer_name       VARCHAR(150) NULL,
    id_user_reviewed    CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    -- الاعتماد أو الإعادة.
    decided_at          DATETIME NULL,
    decider_name        VARCHAR(150) NULL,
    id_user_decided     CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    return_note         TEXT NULL,
    createdAt           DATETIME NOT NULL,
    updatedAt           DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_minutes_submission_version (id_minutes, version),
    KEY idx_minutes_submissions_club (id_club, status),
    KEY idx_minutes_submissions_team (id_team)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
