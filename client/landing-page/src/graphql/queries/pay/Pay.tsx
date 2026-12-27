import {gql} from "@apollo/client";

// صفحة الدفع العامة (2026-12-27): الرابط هو الإذن — بلا تسجيل دخول.
// الحقول مكتوبةً لا مُدرجة: اختبار test-pii-guard يقرأ نص كل استعلامٍ في الموقع ليبقيه عامّاً.
export const PublicCollection = gql`
    query PublicCollection($token: String!) {
        publicCollection(token: $token) {
            kind
            team_name
            title
            reason
            note
            amount
            open_amount
            due_date
            status
            payer_name
            paid
            pending
            payable
            test
            previous_test
            reversed
            receipt {
                receipt_no
                payer_name
                amount
                paid_at
                team_name
                title
                gateway_txn_id
                test
            }
        }
    }
`;

export const StartCollectionPayment = gql`
    mutation StartCollectionPayment($token: String!, $amount: Float, $name: String) {
        startCollectionPayment(token: $token, amount: $amount, name: $name) {
            id
            token
            checkout_url
        }
    }
`;

export const RefreshCollectionPayment = gql`
    mutation RefreshCollectionPayment($token: String!) {
        refreshCollectionPayment(token: $token) {
            kind
            team_name
            title
            reason
            note
            amount
            open_amount
            due_date
            status
            payer_name
            paid
            pending
            payable
            test
            previous_test
            reversed
            receipt {
                receipt_no
                payer_name
                amount
                paid_at
                team_name
                title
                gateway_txn_id
                test
            }
        }
    }
`;
