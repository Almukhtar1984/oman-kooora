-- «غرامات» في «مطالبة فريق برسوم» (العميل، 2026-12-21).
--
-- النادي يغرّم فريقاً أو عدّة فرق بمبلغٍ يكتبه وسببٍ مطلوب، والغرامة بعدها كأي مطالبة:
-- إيصالها، واعتماده، وحذفها ما لم تُدفع.
--
-- request_payments.fee_type  — نوع جديد fine («غرامة»)
-- club_fees.fee_type         — النوع نفسه ليبقى العمودان متطابقين؛ ولا يُحفظ له سعر.
--
-- القيم القائمة كلها باقية بترتيبها، والجديدة في آخرها.
-- Additive and idempotent — safe to re-run. No row changes.

SET @fees_ready := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'club_fees'
      AND COLUMN_NAME = 'fee_type' AND COLUMN_TYPE LIKE '%''fine''%');
SET @sql := IF(@fees_ready = 0,
    'ALTER TABLE club_fees MODIFY COLUMN fee_type ENUM(''player_registration'',''player_registration_under18'',''transfer'',''transfer_external'',''loan'',''loan_external'',''team_registration'',''player_release'',''competition_registration'',''member_registration'',''fine'') NOT NULL',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @pay_ready := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'request_payments'
      AND COLUMN_NAME = 'fee_type' AND COLUMN_TYPE LIKE '%''fine''%');
SET @sql := IF(@pay_ready = 0,
    'ALTER TABLE request_payments MODIFY COLUMN fee_type ENUM(''player_registration'',''player_registration_under18'',''transfer'',''transfer_external'',''loan'',''loan_external'',''team_registration'',''player_release'',''competition_registration'',''member_registration'',''fine'') NOT NULL',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
