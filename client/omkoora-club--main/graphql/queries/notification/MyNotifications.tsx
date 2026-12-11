import { gql } from "@apollo/client";

// إشعارات الحساب نفسه (دعوات الاجتماعات وتذكيرها) — الملف نفسه في اللوحتين.
export const MyNotifications = gql`
    query MyNotifications {
        allNotificationUser { id body isRead createdAt }
    }
`;

export const MarkMyNotificationsAsRead = gql`
    mutation MarkMyNotificationsAsRead {
        markMyNotificationsAsRead
    }
`;
