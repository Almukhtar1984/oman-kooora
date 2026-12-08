-- التوقيع والختم الرسمي للمراسلات (العميل، 2026-12-08).
--
-- العميل: «إعدادات التوقيع والختم… رفع صورة التوقيع وصورة الختم الرسمي…
-- تحديد التوقيع والختم لكل حساب حسب الصلاحيات… استخدامهما يحتاج رمزاً من ستة
-- أرقام… لا أحد يقرؤه ولا حتى مدير النظام… حماية من المحاولات الخاطئة…
-- وتسجيل كل استخدام».
--
-- signature_assets      — صورة توقيع أو ختم لنادٍ أو فريق، أو توقيع حسابٍ بعينه.
--                         الملف في مجلدٍ خاص على الخادم (SIGNATURES_DIR)، لا في
--                         uploads/ الذي يخدمه /images علناً. الاستبدال حذفٌ ليّن:
--                         الخطاب الموقّع قبله يبقى بتوقيعه.
-- signature_grants      — من يوقّع ومن يختم: صفٌّ لكل حساب يضعه مدير الحساب.
-- signature_pins        — رمز التوقيع: تجزئة bcrypt بملحها، وعدّاد المحاولات والقفل.
-- message_signatures    — التوقيع الموضوع على رسالة: من، ومتى، وبأي صورة، ومع
--                         الختم أم بدونه، وبصمة النص ساعة التوقيع.
--                         جدولٌ مستقل: messages لا تُمسّ هنا (جلسة المعاملات تضيف
--                         أعمدتها في 2026-12-09_message_transactions.sql).
-- signature_audit_logs  — سجل الاستخدام: يُضاف إليه ولا يُعدَّل.
--
-- Additive only — new tables, no row changes. Idempotent — safe to re-run.

CREATE TABLE IF NOT EXISTS signature_assets (
    id           CHAR(36)    NOT NULL,
    kind         ENUM('signature','stamp') NOT NULL,
    file         VARCHAR(64) NOT NULL,
    id_club      CHAR(36)    NULL,
    id_team      CHAR(36)    NULL,
    -- توقيع حسابٍ بعينه؛ NULL = توقيع الجهة أو ختمها.
    id_user      CHAR(36)    NULL,
    id_uploader  CHAR(36)    NULL,
    createdAt    DATETIME    NOT NULL,
    updatedAt    DATETIME    NOT NULL,
    deletedAt    DATETIME    NULL,
    PRIMARY KEY (id),
    KEY idx_signature_assets_club (id_club, kind),
    KEY idx_signature_assets_team (id_team, kind),
    KEY idx_signature_assets_user (id_user, kind)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS signature_grants (
    id             CHAR(36)   NOT NULL,
    id_user        CHAR(36)   NOT NULL,
    id_club        CHAR(36)   NULL,
    id_team        CHAR(36)   NULL,
    can_sign       TINYINT(1) NOT NULL DEFAULT 0,
    can_stamp      TINYINT(1) NOT NULL DEFAULT 0,
    id_granted_by  CHAR(36)   NULL,
    createdAt      DATETIME   NOT NULL,
    updatedAt      DATETIME   NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_signature_grants_user (id_user),
    KEY idx_signature_grants_club (id_club),
    KEY idx_signature_grants_team (id_team)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS signature_pins (
    id              CHAR(36)     NOT NULL,
    id_user         CHAR(36)     NOT NULL,
    -- bcrypt: الملح داخل التجزئة. لا يُعاد إلى أي واجهة.
    pin_hash        VARCHAR(100) NULL,
    failed_count    INT          NOT NULL DEFAULT 0,
    lock_count      INT          NOT NULL DEFAULT 0,
    locked_until    DATETIME     NULL,
    pin_changed_at  DATETIME     NULL,
    createdAt       DATETIME     NOT NULL,
    updatedAt       DATETIME     NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_signature_pins_user (id_user)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS message_signatures (
    id                  CHAR(36)     NOT NULL,
    id_message          CHAR(36)     NOT NULL,
    id_user             CHAR(36)     NOT NULL,
    signer_name         VARCHAR(150) NULL,
    signer_title        VARCHAR(100) NULL,
    id_signature_asset  CHAR(36)     NOT NULL,
    id_stamp_asset      CHAR(36)     NULL,
    with_stamp          TINYINT(1)   NOT NULL DEFAULT 0,
    -- sha256 الموضوع والنص ساعة التوقيع.
    content_hash        VARCHAR(64)  NOT NULL,
    id_club             CHAR(36)     NULL,
    id_team             CHAR(36)     NULL,
    createdAt           DATETIME     NOT NULL,
    updatedAt           DATETIME     NOT NULL,
    PRIMARY KEY (id),
    -- رسالة واحدة، توقيع واحد.
    UNIQUE KEY uq_message_signatures_message (id_message),
    KEY idx_message_signatures_user (id_user)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS signature_audit_logs (
    id              CHAR(36)     NOT NULL,
    action          VARCHAR(32)  NOT NULL,
    id_user         CHAR(36)     NULL,
    id_target_user  CHAR(36)     NULL,
    id_message      CHAR(36)     NULL,
    id_club         CHAR(36)     NULL,
    id_team         CHAR(36)     NULL,
    with_stamp      TINYINT(1)   NULL,
    detail          VARCHAR(255) NULL,
    ip              VARCHAR(64)  NULL,
    user_agent      VARCHAR(255) NULL,
    createdAt       DATETIME(3)  NOT NULL,
    PRIMARY KEY (id),
    KEY idx_signature_audit_club (id_club, createdAt),
    KEY idx_signature_audit_team (id_team, createdAt),
    KEY idx_signature_audit_user (id_user, createdAt),
    KEY idx_signature_audit_message (id_message)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
