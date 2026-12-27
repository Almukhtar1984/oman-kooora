-- «رسوم العضوية السنوية — تحت 18 سنة» (موظف نادٍ، 2026-12-27).
--
-- قائمة الأسعار فيها رسوم العضوية بسعرٍ واحد، والنادي يأخذ ممن هو دون الثامنة عشرة أقلّ،
-- فكان يصحّح كل مطالبة بيده. فلها نوعٌ مستقل كما لتسجيل اللاعب تحت 18:
--
-- club_fees.fee_type         — member_registration_under18 (سعر النادي لها)
-- request_payments.fee_type  — النوع نفسه (المطالبة به)
--
-- القيم القائمة كلها باقية بترتيبها (ومنها fine)، والجديدة في آخرها.
-- Additive and idempotent — safe to re-run. No row changes.

SET @fees_ready := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'club_fees'
      AND COLUMN_NAME = 'fee_type' AND COLUMN_TYPE LIKE '%''member_registration_under18''%');
SET @sql := IF(@fees_ready = 0,
    'ALTER TABLE club_fees MODIFY COLUMN fee_type ENUM(''player_registration'',''player_registration_under18'',''transfer'',''transfer_external'',''loan'',''loan_external'',''team_registration'',''player_release'',''competition_registration'',''member_registration'',''fine'',''member_registration_under18'') NOT NULL',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @pay_ready := (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'request_payments'
      AND COLUMN_NAME = 'fee_type' AND COLUMN_TYPE LIKE '%''member_registration_under18''%');
SET @sql := IF(@pay_ready = 0,
    'ALTER TABLE request_payments MODIFY COLUMN fee_type ENUM(''player_registration'',''player_registration_under18'',''transfer'',''transfer_external'',''loan'',''loan_external'',''team_registration'',''player_release'',''competition_registration'',''member_registration'',''fine'',''member_registration_under18'') NOT NULL',
    'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
