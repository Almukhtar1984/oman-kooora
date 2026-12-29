import { gql } from "@apollo/client";

// أرصدة الأندية من الدفع الإلكتروني: ما تحصّل لكل نادٍ في حساب المنصة، وما حُوّل إليه.
//
// الحقول المشتركة fragment في الوثيقة نفسها، لا نصٌّ يُدرج بـ ${…}: فحص الخادم
// (tests/test-client-graphql.mjs) يتخطّى كل وثيقة فيها إدراج، فلا يرى انحرافها.

export const CLUB_BALANCES = gql`
    fragment BalanceLedger on ClubLedger {
        collected
        payments
        transferred
        fees
        balance
        review
        last_payment_at
        last_payout_at
    }

    query ClubBalances($mode: String) {
        clubBalances(mode: $mode) {
            mode
            totals { ...BalanceLedger }
            clubs {
                id_club
                club_name
                ledger { ...BalanceLedger }
            }
        }
    }
`;

export const CLUB_STATEMENT = gql`
    fragment StatementLedger on ClubLedger {
        collected
        payments
        transferred
        fees
        balance
        review
        last_payment_at
        last_payout_at
    }

    query ClubStatement($id_club: ID, $mode: String) {
        clubStatement(id_club: $id_club, mode: $mode) {
            id_club
            club_name
            mode
            has_test
            ledger { ...StatementLedger }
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
                createdAt
            }
        }
    }
`;

export const ADD_CLUB_PAYOUT = gql`
    mutation AddClubPayout($content: clubPayoutInput!) {
        addClubPayout(content: $content) {
            status
            message
        }
    }
`;

export const CANCEL_CLUB_PAYOUT = gql`
    mutation CancelClubPayout($id: ID!, $reason: String!) {
        cancelClubPayout(id: $id, reason: $reason) {
            status
            message
        }
    }
`;
