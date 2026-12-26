-- حساب Paymob لكل جهة (2026-12-27).
--
-- العميل: «يجب أن تكون المدفوعات مرتبطة بالحساب البنكي الخاص بالفريق أو الجهة
-- المستفيدة… دون مرور الأموال عبر حساب منصة الطموح». فلكل نادٍ ولكل فريق حسابه
-- التاجر في Paymob، يربطه بنفسه، والمال يذهب إليه مباشرة.
--
-- payment_gateway_accounts
--   owner_type        platform (الصفّان الحاليان paymob-test وpaymob-live، كما هما)
--                     | club | team. الافتراضي platform: الصفّان القائمان لا يتغيّران.
--   id_team           الفريق صاحب الحساب (owner_type = team). ولحساب النادي id_club.
--   suspended…        مفتاح طوارئ السوبر أدمن: حسابٌ موقوف لا يُدفع به، ولا تعيد
--                     الجهة تفعيله حتى يرفع السوبر أدمن الإيقاف.
--   keys_updated_at   آخر حفظٍ للمفاتيح — ما تراه الجهة بدل المفاتيح نفسها.
--   last_tested_at    آخر «اختبار الاتصال» ونتيجته.
--
-- معرّف حساب الجهة يُشتق ثابتاً من (الجهة، الوضع) في الكود: صفٌّ واحد لكل وضع.
--
-- Additive only — no existing row changes, no backfill. Idempotent — safe to re-run.

SET @tbl := 'payment_gateway_accounts';

SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = @tbl AND COLUMN_NAME = 'owner_type');
SET @sql := IF(@has = 0,
    "ALTER TABLE payment_gateway_accounts ADD COLUMN owner_type ENUM('platform','club','team') NOT NULL DEFAULT 'platform' AFTER mode",
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = @tbl AND COLUMN_NAME = 'id_team');
SET @sql := IF(@has = 0,
    'ALTER TABLE payment_gateway_accounts ADD COLUMN id_team CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL AFTER id_club',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = @tbl AND COLUMN_NAME = 'suspended');
SET @sql := IF(@has = 0,
    'ALTER TABLE payment_gateway_accounts ADD COLUMN suspended TINYINT(1) NOT NULL DEFAULT 0 AFTER active',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = @tbl AND COLUMN_NAME = 'suspended_reason');
SET @sql := IF(@has = 0,
    'ALTER TABLE payment_gateway_accounts ADD COLUMN suspended_reason VARCHAR(255) NULL AFTER suspended',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = @tbl AND COLUMN_NAME = 'suspended_at');
SET @sql := IF(@has = 0,
    'ALTER TABLE payment_gateway_accounts ADD COLUMN suspended_at DATETIME NULL AFTER suspended_reason',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = @tbl AND COLUMN_NAME = 'id_suspended_by');
SET @sql := IF(@has = 0,
    'ALTER TABLE payment_gateway_accounts ADD COLUMN id_suspended_by CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL AFTER suspended_at',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = @tbl AND COLUMN_NAME = 'keys_updated_at');
SET @sql := IF(@has = 0,
    'ALTER TABLE payment_gateway_accounts ADD COLUMN keys_updated_at DATETIME NULL',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = @tbl AND COLUMN_NAME = 'last_tested_at');
SET @sql := IF(@has = 0,
    'ALTER TABLE payment_gateway_accounts ADD COLUMN last_tested_at DATETIME NULL',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = @tbl AND COLUMN_NAME = 'last_test_ok');
SET @sql := IF(@has = 0,
    'ALTER TABLE payment_gateway_accounts ADD COLUMN last_test_ok TINYINT(1) NULL',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- حساب الجهة يُطلب بجهته: النادي بـ (owner_type, id_club)، والفريق بـ id_team.
SET @has := (SELECT COUNT(*) FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = @tbl AND INDEX_NAME = 'idx_payment_gateway_accounts_owner');
SET @sql := IF(@has = 0,
    'ALTER TABLE payment_gateway_accounts ADD KEY idx_payment_gateway_accounts_owner (owner_type, id_club, id_team)',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- «آخر دفعة» لكل حساب في صفحة السوبر أدمن.
SET @has := (SELECT COUNT(*) FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payment_transactions' AND INDEX_NAME = 'idx_payment_transactions_account');
SET @sql := IF(@has = 0,
    'ALTER TABLE payment_transactions ADD KEY idx_payment_transactions_account (id_account, status, paid_at)',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
