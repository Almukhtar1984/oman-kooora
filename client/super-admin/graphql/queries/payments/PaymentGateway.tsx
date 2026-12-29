import { gql } from "@apollo/client";

// إعدادات بوابة الدفع (السوبر أدمن وحده). المفاتيح لا تعود: محفوظٌ أم لا، وآخر أربعة.
export const PAYMENT_GATEWAY = gql`
    query PaymentGateway {
        paymentGateway {
            club_accounts_enabled
            team_accounts_enabled
            linking_updated_at
            linking_updated_by
            webhook_url
            redirection_url
            last_event_at
            last_event_verified
            accounts {
                mode
                active
                missing
                secret_key { stored last4 }
                public_key { stored last4 }
                hmac_secret { stored last4 }
                api_key { stored last4 }
                integration_card
                integration_omannet
                id_club
                keys_updated_at
                last_tested_at
                last_test_ok
            }
        }
    }
`;

export const SAVE_PAYMENT_GATEWAY = gql`
    mutation SavePaymentGateway($content: paymentGatewayInput!) {
        savePaymentGateway(content: $content) {
            status
            message
        }
    }
`;

export const SET_PAYMENT_GATEWAY_ACTIVE = gql`
    mutation SetPaymentGatewayActive($mode: String!, $active: Boolean!) {
        setPaymentGatewayActive(mode: $mode, active: $active) {
            status
            message
        }
    }
`;

export const TEST_PAYMENT_GATEWAY = gql`
    mutation TestPaymentGateway($mode: String!) {
        testPaymentGateway(mode: $mode) {
            ok
            message
        }
    }
`;

// «ربط حسابات الأندية» (kind: club) و«ربط حسابات الفرق» (kind: team) — مفتاحان مستقلان (2026-12-29).
export const SET_ENTITY_ACCOUNTS_ENABLED = gql`
    mutation SetEntityAccountsEnabled($kind: String!, $enabled: Boolean!) {
        setEntityAccountsEnabled(kind: $kind, enabled: $enabled) {
            status
            message
        }
    }
`;
