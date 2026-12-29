-- رسوم الأندية إلى حساب المنصة، وربط الحسابات مفتاحان يفعّلهما السوبر أدمن (2026-12-29).
--
-- قاعدتان:
--   • رسوم الأندية (request_payments) — قرار صاحب المنصة (2026-12-29): «مبدئيا كلش في حساب الاستاذ الى ان
--     نفعللهم ميزة ربط حسباتهم خليها كميزة المالك يفعل و يلغي ومبدءيا مطفية».
--   • تحصيلات الفرق (/pay/<token>) — شرط العميل (2026-12-24): إلى حساب الفريق «دون مرور الأموال عبر حساب منصة
--     الطموح». فلا تُدفع إلى حساب المنصة أبداً.
--
-- payment_settings — صفٌّ واحد (id = 'default')، وغيابه مطفأ في المفتاحين:
--   club_accounts_enabled  «ربط حسابات الأندية». 0 (الافتراضي): كل الرسوم إلى حساب المنصة، ولو كان للنادي حسابٌ
--                          مفعّل محفوظ. 1: من له حسابٌ مكتمل مفعّل تُدفع إليه رسومه، والبقية إلى حساب المنصة.
--   team_accounts_enabled  «ربط حسابات الفرق». 0 (الافتراضي): لا ربط ولا روابط تحصيل جديدة، والرابط المفتوح لا يبدأ
--                          دفعاً (والجارية تكمل على حساب الفريق). 1: يربط الفريق حسابه وتنزل فيه تحصيلاته.
--   id_updated_by          من غيّر أحدهما آخر مرة (والسجلّ الكامل في action_logs).
--
-- لا يُفعّل شيءٌ هنا: لا صفّ يُكتب، ولا يُمسّ payment_gateway_accounts — الوضع الحقيقي لحساب المنصة يبقى مطفأً
-- حتى يفعّله صاحب المنصة بيده من «الدفع الإلكتروني».
--
-- Additive only. Idempotent — safe to re-run.

CREATE TABLE IF NOT EXISTS payment_settings (
    id                     VARCHAR(32) NOT NULL,
    club_accounts_enabled  TINYINT(1) NOT NULL DEFAULT 0,
    team_accounts_enabled  TINYINT(1) NOT NULL DEFAULT 0,
    id_updated_by          CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    createdAt              DATETIME NOT NULL,
    updatedAt              DATETIME NOT NULL,
    PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
