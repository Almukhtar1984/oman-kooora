-- اللوائح والأنظمة (العميل، 2026-12-24).
--
-- «أيقونة جديدة في لوحة النادي باسم اللوائح والأنظمة، بفكرة الاستمارات نفسها»: النادي
-- يضيف لائحةً أو نظاماً (عنوان، وصف مختصر، ملف PDF)، يحفظها مسودةً أو ينشرها، فتظهر
-- لكل فرق النادي تطّلع عليها وتحمّل ملفها. وحين يستبدل ملفها تظهر النسخة الجديدة.
--
-- club_regulations          — اللائحة نفسها. status: draft (لا يراها إلا ناديها) أو published
--                             (تراها فرقه). file آخر ملفٍ رُفع لها، وversion رقمه: يبدأ 1
--                             ويزيد مع كل استبدال. published_at آخر نشر — يُقرأ منه «نُشرت في».
-- club_regulation_versions  — كل ملفٍ رُفع للائحة، الأول وما بعده: النسخة السابقة لا تُمحى
--                             حين تُستبدل، ويراها ناديها في «النسخ السابقة». والفريق يرى
--                             الأخيرة وحدها.
--
-- الملفات في المجلد الخاص (private_uploads/files) لا في /images: لا تُفتح إلا برابطٍ موقّع.
--
-- Additive only — no existing row changes, no backfill. Idempotent — safe to re-run.

CREATE TABLE IF NOT EXISTS club_regulations (
    id               CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_club          CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    title            VARCHAR(255) NOT NULL,
    description      TEXT NULL,
    file             VARCHAR(255) NOT NULL,
    version          INT NOT NULL DEFAULT 1,
    status           ENUM('draft','published') NOT NULL DEFAULT 'draft',
    published_at     DATETIME NULL,
    id_created_by    CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    id_updated_by    CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    createdAt        DATETIME NOT NULL,
    updatedAt        DATETIME NOT NULL,
    deletedAt        DATETIME NULL,
    PRIMARY KEY (id),
    KEY idx_club_regulations_club (id_club, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS club_regulation_versions (
    id               CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_regulation    CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    version          INT NOT NULL,
    file             VARCHAR(255) NOT NULL,
    id_uploaded_by   CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    createdAt        DATETIME NOT NULL,
    updatedAt        DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_club_regulation_versions (id_regulation, version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
