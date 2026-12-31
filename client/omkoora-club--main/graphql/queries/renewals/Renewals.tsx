import { gql } from "@apollo/client";

// تجديد انتساب الفرق بمهلةٍ وقفل (العميل، 2026-12-31): قائمة النادي وأفعالها.
export const ClubRenewals = gql`
    query ClubRenewals($year: Int) {
        clubRenewals(year: $year) {
            year
            days
            amount
            today
            rows {
                stage
                team { id name }
                claim {
                    id
                    amount
                    status
                    year
                    due_date
                    days_left
                    lock_after_due
                    payment_method
                    decision_note
                }
            }
            counts { renewed waived review locked overdue due open none }
        }
    }
`;

export const SendRenewalReminders = gql`
    mutation SendRenewalReminders($content: contentRenewalReminder!, $idTeams: [ID!]!) {
        sendRenewalReminders(content: $content, idTeams: $idTeams) {
            created
            attached
            skipped
            due_date
            message
        }
    }
`;

export const ExtendRenewal = gql`
    mutation ExtendRenewal($id: ID!, $days: Int!) {
        extendRenewal(id: $id, days: $days) { status message }
    }
`;

export const WaiveRenewal = gql`
    mutation WaiveRenewal($id: ID!, $reason: String!) {
        waiveRenewal(id: $id, reason: $reason) { status message }
    }
`;

export const WithdrawRenewalReminder = gql`
    mutation WithdrawRenewalReminder($id: ID!, $reason: String) {
        withdrawRenewalReminder(id: $id, reason: $reason) { status message }
    }
`;

export const SaveRenewalDays = gql`
    mutation SaveRenewalDays($days: Int!) {
        saveRenewalDays(days: $days) { status message }
    }
`;
