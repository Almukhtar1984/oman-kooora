import { gql } from "@apollo/client";

// مدفوعات الفريق: ما يطالب به النادي، وما دفعه الفريق فعلاً.
export const RequestPayments = gql`
    query RequestPayments($status: String) {
        requestPayments(status: $status) {
            id
            fee_type
            label
            subject
            subject_card
            subject_birth
            subject_age
            amount
            status
            reference_number
            payment_method
            gateway_txn_id
            online_payable
            online_test
            receipt
            note
            year
            due_date
            days_left
            lock_after_due
            decision_note
            paid_at
            decided_at
            createdAt
            club { id name }
        }
    }
`;

// الفريق يرفع صورة الإيصال مع الرقم المرجعي للتحويل.
export const SubmitPaymentReceipt = gql`
    mutation SubmitPaymentReceipt($id: ID!, $reference_number: String!, $receipt: Upload, $amount: Float) {
        submitPaymentReceipt(id: $id, reference_number: $reference_number, receipt: $receipt, amount: $amount) {
            status
        }
    }
`;

// إيصالٌ واحد لعدّة مطالبات — موسم المسابقات: ثلاث إعارات وانتقال بتحويلٍ واحد.
// كل مطالبة تحمل الإيصال ورقمه، فيعرف النادي ما سدّده كل جزء.
export const SubmitPaymentsReceipt = gql`
    mutation SubmitPaymentsReceipt($ids: [ID!]!, $reference_number: String!, $receipt: Upload, $amount: Float) {
        submitPaymentsReceipt(ids: $ids, reference_number: $reference_number, receipt: $receipt, amount: $amount) {
            status
            message
        }
    }
`;

// تجديد الانتساب بمهلةٍ وقفل (العميل، 2026-12-31): الشريط الأحمر وصفحة القفل. ويُسمح به ولوحة الفريق مقفلة.
export const TeamRenewal = gql`
    query TeamRenewal {
        teamRenewal {
            locked
            canPay
            message
            claims {
                id
                fee_type
                label
                amount
                year
                note
                status
                due_date
                days_left
                lock_after_due
                renewal_stage
                decision_note
                reference_number
                receipt
                payment_method
                online_payable
                online_test
            }
        }
    }
`;
