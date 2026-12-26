import { gql } from "@apollo/client";

// الدفع الإلكتروني (2026-12-21): هل لنادي الفريق حسابٌ مفعّل؟ وزرّ كل مطالبة من
// online_payable — المال إلى حساب النادي الذي أصدرها (2026-12-27).
export const OnlinePaymentAvailable = gql`
    query OnlinePaymentAvailable {
        onlinePaymentAvailable
    }
`;

// يفتح دفعةً لمطالبةٍ واحدة، ويعود برابط صفحة الدفع عند Paymob.
export const StartOnlinePayment = gql`
    mutation StartOnlinePayment($idPayment: ID!) {
        startOnlinePayment(idPayment: $idPayment) {
            id
            checkout_url
        }
    }
`;

// حال الدفعة كما يعرفها الخادم — لا كما يقول رابط العودة.
export const OnlinePayment = gql`
    query OnlinePayment($ref: ID!) {
        onlinePayment(ref: $ref) {
            id
            status
            amount
            label
            gateway_txn_id
            paid_at
            test
            unapplied
        }
    }
`;

// دفعةٌ ما زالت معلّقة: يسأل الخادم Paymob عنها.
export const RefreshOnlinePayment = gql`
    mutation RefreshOnlinePayment($ref: ID!) {
        refreshOnlinePayment(ref: $ref) {
            id
            status
            amount
            label
            gateway_txn_id
            paid_at
            test
            unapplied
        }
    }
`;
