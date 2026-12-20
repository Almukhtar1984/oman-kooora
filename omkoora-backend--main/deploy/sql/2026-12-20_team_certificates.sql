-- شهادة انتساب الفريق للنادي (العميل، 2026-12-20).
--
-- «بعد أن يدفع الفريق رسوم الانتساب ويعتمدها النادي، تظهر في صفحة الفريق شهادة
-- انتساب… النموذج واحد لكل الأندية: يختلف فيه شعار النادي ورقم قرار الإشهار…
-- وعليها توقيع رئيس النادي وختمه إلكترونياً كما في المراسلات».
--
-- clubs.decree_number, decree_year — قرار الإشهار الوزاري («218 / 2022م»). بلا رقمٍ لا
--                                    تُوقَّع شهادة («أكمل بيانات الإشهار»).
-- clubs.name_en                    — اسم النادي بالإنجليزية لترويسة اليسار؛ بدونه تُطبع
--                                    الترويسة العربية وحدها.
-- clubs.directorate_ar             — «إدارة الثقافة والرياضة والشباب بمحافظة …» حين يكتبها
--                                    النادي بنفسه؛ NULL: تُشتق من المحافظة.
-- request_payments.year            — سنة الانتساب التي تسدّدها المطالبة. المطالبات القائمة
--                                    تبقى بلا سنة (لا ترحيل): تُقرأ سنتها من بيانها عند
--                                    الاعتماد، وإلا سألت نافذة الاعتماد عنها.
-- signature_grants.signer_title    — «الصفة في التوقيع» لكل حسابٍ مخوَّل («رئيس النادي»…).
-- team_certificates                — الشهادة: «بانتظار التوقيع» ثم «صادرة» أو «ملغاة» بسببها.
--                                    عند التوقيع تُثبَّت لقطةٌ من اسم النادي والفريق ونص
--                                    الإشهار وسطري الإدارة والشعار والموقّع وصفته والتاريخ —
--                                    فتعديل بيانات النادي بعدها لا يغيّر شهادةً صدرت.
--                                    شهادةٌ حيّة واحدة لكل فريق في كل سنة: يحرسها قفل صفّ
--                                    الفريق في معاملة الإنشاء (لا فهرس فريد جزئي في MySQL).
-- document_signatures              — التوقيع على وثيقةٍ ما (doc_type, doc_id): الشهادات اليوم،
--                                    والمحاضر والاستمارات لاحقاً. message_signatures باقٍ كما هو.
--
-- الرقم التسلسلي AFF-2027-0001 لكل نادٍ في كل سنة من meeting_counters (kind = 'certificate')
-- على نسق أرقام الاجتماعات والمحاضر — لا جدول عدّاد جديد.
--
-- Additive only — no existing row changes, no backfill. Idempotent — safe to re-run.

-- ── clubs: بيانات الشهادة ──

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'clubs' AND COLUMN_NAME = 'decree_number');
SET @sql := IF(@has_col = 0,
    'ALTER TABLE clubs ADD COLUMN decree_number VARCHAR(30) NULL',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'clubs' AND COLUMN_NAME = 'decree_year');
SET @sql := IF(@has_col = 0,
    'ALTER TABLE clubs ADD COLUMN decree_year INT NULL',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'clubs' AND COLUMN_NAME = 'name_en');
SET @sql := IF(@has_col = 0,
    'ALTER TABLE clubs ADD COLUMN name_en VARCHAR(255) NULL',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'clubs' AND COLUMN_NAME = 'directorate_ar');
SET @sql := IF(@has_col = 0,
    'ALTER TABLE clubs ADD COLUMN directorate_ar VARCHAR(255) NULL',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ── request_payments: سنة الانتساب ──

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'request_payments' AND COLUMN_NAME = 'year');
SET @sql := IF(@has_col = 0,
    'ALTER TABLE request_payments ADD COLUMN year INT NULL',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ── signature_grants: الصفة في التوقيع ──

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'signature_grants' AND COLUMN_NAME = 'signer_title');
SET @sql := IF(@has_col = 0,
    'ALTER TABLE signature_grants ADD COLUMN signer_title VARCHAR(100) NULL',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ── الشهادات ──

CREATE TABLE IF NOT EXISTS team_certificates (
    id               CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_club          CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_team          CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    year             INT NOT NULL,
    status           ENUM('pending','issued','cancelled') NOT NULL DEFAULT 'pending',
    -- AFF-2027-0001: يُعطى عند التوقيع، فلا تترك شهادةٌ أُلغيت قبله ثغرةً في الأرقام.
    serial           VARCHAR(20) NULL,
    -- ما أنشأها: اعتماد إيصال مطالبةٍ مستقلة (payment) أو الاعتماد النهائي على المسار (road).
    source           ENUM('payment','road') NOT NULL,
    id_payment       CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    id_flow          CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    -- اعتُمد طلبها بإعفاءٍ مكتوب من الرسوم.
    fee_waived       TINYINT(1) NOT NULL DEFAULT 0,
    id_created_by    CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    -- اللقطة ساعة التوقيع: ما يُطبع، ولا يتغيّر بعده.
    club_name        VARCHAR(255) NULL,
    club_name_en     VARCHAR(255) NULL,
    club_logo        VARCHAR(255) NULL,
    team_name        VARCHAR(255) NULL,
    decree_text      VARCHAR(60) NULL,
    directorate_ar   VARCHAR(255) NULL,
    directorate_en   VARCHAR(255) NULL,
    signer_name      VARCHAR(150) NULL,
    signer_title     VARCHAR(255) NULL,
    issued_at        DATETIME NULL,
    -- «صدر بتاريخ» — يوم التوقيع بتوقيت مسقط.
    issued_on        DATE NULL,
    cancelled_at     DATETIME NULL,
    cancel_reason    VARCHAR(255) NULL,
    id_cancelled_by  CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    createdAt        DATETIME NOT NULL,
    updatedAt        DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_team_certificates_serial (id_club, serial),
    KEY idx_team_certificates_team (id_team, year, status),
    KEY idx_team_certificates_club (id_club, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── التوقيع على الوثائق ──

CREATE TABLE IF NOT EXISTS document_signatures (
    id                  CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    -- team_certificate اليوم.
    doc_type            VARCHAR(32) NOT NULL,
    doc_id              CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_user             CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    signer_name         VARCHAR(150) NULL,
    signer_title        VARCHAR(255) NULL,
    -- الصورتان كما كانتا يوم التوقيع: الاستبدال بعده حذفٌ ليّن لا يمسّهما.
    id_signature_asset  CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_stamp_asset      CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    with_stamp          TINYINT(1) NOT NULL DEFAULT 0,
    -- sha256 ما وُقّع عليه: وثيقةٌ عُدّلت بعده لا يظهر عليها التوقيع.
    content_hash        VARCHAR(64) NOT NULL,
    id_club             CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    id_team             CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    signed_at           DATETIME NOT NULL,
    createdAt           DATETIME NOT NULL,
    updatedAt           DATETIME NOT NULL,
    PRIMARY KEY (id),
    -- حسابٌ واحد يوقّع الوثيقة مرةً واحدة. والشهادة توقيعٌ واحد: يحرسه قفل صفّها.
    UNIQUE KEY uq_document_signatures_signer (doc_type, doc_id, id_user),
    KEY idx_document_signatures_doc (doc_type, doc_id),
    KEY idx_document_signatures_user (id_user)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
