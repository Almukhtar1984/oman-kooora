import { gql } from "@apollo/client";

// حسابات الجهات في Paymob (2026-12-27): كل نادٍ وفريق ربط حسابه — بلا مفاتيح، للسوبر أدمن أيضاً.
export const ENTITY_PAYMENT_ACCOUNTS = gql`
    query EntityPaymentAccounts {
        entityPaymentAccounts {
            id
            owner_type
            owner_name
            club_name
            mode
            active
            suspended
            suspended_reason
            complete
            keys_updated_at
            last_tested_at
            last_test_ok
            last_paid_at
        }
    }
`;

// مفتاح الطوارئ: إيقاف حساب جهة، أو رفع إيقافه (والجهة تعيد التفعيل بنفسها).
export const SET_PAYMENT_ACCOUNT_SUSPENDED = gql`
    mutation SetPaymentAccountSuspended($id: ID!, $suspended: Boolean!, $reason: String) {
        setPaymentAccountSuspended(id: $id, suspended: $suspended, reason: $reason) {
            status
            message
        }
    }
`;

// تنبيهات حساب السوبر أدمن نفسه — منها تفعيل جهةٍ الدفعَ الحقيقي.
export const MY_NOTIFICATIONS = gql`
    query MyNotifications {
        allNotificationUser {
            id
            body
            isRead
            createdAt
        }
    }
`;

export const MARK_MY_NOTIFICATIONS_READ = gql`
    mutation MarkMyNotificationsAsRead {
        markMyNotificationsAsRead
    }
`;
