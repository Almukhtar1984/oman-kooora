import { gql } from "@apollo/client";

// «كشف الدفع الإلكتروني» (2026-12-25): ما دفعته فرق النادي إلكترونياً في حساب
// المنصة، وما حوّلته إدارة المنصة إليه، والمتبقي له. حساب النادي يقرأ كشف ناديه
// وحده: الخادم يأخذ النادي من الحساب لا من الطلب.
export const PaymentStatement = gql`
    query PaymentStatement($mode: String) {
        clubStatement(mode: $mode) {
            id_club
            club_name
            mode
            has_test
            ledger {
                collected
                payments
                transferred
                fees
                balance
                review
                last_payment_at
                last_payout_at
            }
            payments {
                id
                paid_at
                amount
                team_name
                label
                note
                gateway_txn_id
                claim_status
                counted
                attention
                attention_label
            }
            payouts {
                id
                amount
                fees
                transferred_at
                bank_reference
                note
                attachment
                status
                cancel_reason
                cancelled_at
                created_by
            }
        }
    }
`;
