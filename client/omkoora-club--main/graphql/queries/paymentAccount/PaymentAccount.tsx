import { gql } from "@apollo/client";

// حساب Paymob لجهتك (2026-12-27): المال يذهب إليه مباشرة حين يُفعَّل مفتاح نوعها (2026-12-29، enabled):
// «ربط حسابات الأندية» أو «ربط حسابات الفرق». والمفاتيح تُكتب ولا تُقرأ — يعود «محفوظ» وتاريخ آخر تعديل فقط.
export const MyPaymentAccount = gql`
    query MyPaymentAccount {
        myPaymentAccount {
            enabled
            owner_type
            owner_name
            redirection_url
            accounts {
                id
                mode
                active
                suspended
                suspended_reason
                missing
                secret_key
                public_key
                hmac_secret
                api_key
                integration_card
                integration_omannet
                keys_updated_at
                last_tested_at
                last_test_ok
                webhook_url
            }
        }
    }
`;

export const SaveMyPaymentAccount = gql`
    mutation SaveMyPaymentAccount($content: myPaymentAccountInput!) {
        saveMyPaymentAccount(content: $content) { status message }
    }
`;

export const SetMyPaymentAccountActive = gql`
    mutation SetMyPaymentAccountActive($mode: String!, $active: Boolean!) {
        setMyPaymentAccountActive(mode: $mode, active: $active) { status message }
    }
`;

export const TestMyPaymentAccount = gql`
    mutation TestMyPaymentAccount($mode: String!) {
        testMyPaymentAccount(mode: $mode) { ok message }
    }
`;

// ربط حساب جهتك مفعّلٌ؟ (2026-12-29) — الخادم يجيب بمفتاح نوعها، وبه تظهر صفحة «الدفع الإلكتروني» أو تختفي.
export const EntityPaymentAccountsEnabled = gql`
    query EntityPaymentAccountsEnabled {
        entityPaymentAccountsEnabled
    }
`;
