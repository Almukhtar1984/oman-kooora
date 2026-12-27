-- التوقيع والختم الإلكترونيان في الاستمارات (العميل، 2026-12-20 — الطلب 6).
--
-- «حين يوافق الفريق يظهر في الاستمارة اسم الرئيس أو أمين السر، حسب المفوَّض، مع توقيعه
-- وختم الفريق. ثم يضع النادي توقيعه وختمه الإلكترونيين كذلك».
--
-- e_forms — الاستمارة مستندٌ محفوظ مرقّم، يُولَّد من طلب المسار نفسه (انتقال، إعارة،
--            استقالة، وموافقة ولي الأمر في تسجيل عضوٍ دون 18 سنة).
--   serial, version — EF-السنة-الرقم لكل نادٍ معتمِد في كل سنة (meeting_counters، kind
--                     'eform' — لا جدول عدّاد جديد). والإصدار يزيد حين يُعاد الطلب للتعديل
--                     بعد توقيعه: يُلغى الموقَّع ويصدر غيره بالرقم نفسه.
--   template        — قالب النص الذي تُقرأ به اللقطة في الواجهة (v1 اليوم)، فنماذج العميل
--                     الموحّدة حين تصل قالبٌ جديد، ولا يتغيّر نصّ ما وُقّع.
--   snapshot        — بيانات الاستمارة (JSON). تتبع الطلب حتى أول توقيع، ثم تُجمَّد (frozen_at).
--   id_team_from, id_team_to, id_club_from, id_club — أطراف الطلب: هم وحدهم يرونها، ولكلٍّ
--                     خانة توقيعه حين يحين دوره. id_club النادي المعتمِد على المسار.
--   notified        — الخانات التي أُشعر أصحابها بأنها بانتظار توقيعهم (JSON)، كي لا يتكرّر.
--
-- والتوقيعات في document_signatures (doc_type = 'e_form') كشهادات الانتساب: لا جدول توقيع ثانٍ.
--
-- Additive only — no existing row changes, no backfill. Idempotent — safe to re-run.

CREATE TABLE IF NOT EXISTS e_forms (
    id             CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id_flow        CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    form_type      ENUM('transfer','loan','resignation','guardian') NOT NULL,
    template       VARCHAR(16) NOT NULL DEFAULT 'v1',
    serial         VARCHAR(24) NOT NULL,
    version        INT NOT NULL DEFAULT 1,
    status         ENUM('active','cancelled') NOT NULL DEFAULT 'active',
    snapshot       MEDIUMTEXT NOT NULL,
    id_team_from   CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    id_team_to     CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    id_club_from   CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    id_club        CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    notified       VARCHAR(255) NULL,
    frozen_at      DATETIME NULL,
    id_previous    CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    cancelled_at   DATETIME NULL,
    cancel_reason  VARCHAR(255) NULL,
    createdAt      DATETIME NOT NULL,
    updatedAt      DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_e_forms_version (id_flow, version),
    KEY idx_e_forms_flow (id_flow, status),
    KEY idx_e_forms_team_from (id_team_from, status),
    KEY idx_e_forms_team_to (id_team_to, status),
    KEY idx_e_forms_club (id_club, status),
    KEY idx_e_forms_club_from (id_club_from, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
