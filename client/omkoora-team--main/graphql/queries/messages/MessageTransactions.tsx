import {gql} from "@apollo/client";

// نظام المراسلات (العميل، 2026-12-08): إرسال المسودة، وحالة المعاملة، وأرشفة
// نسختك، والقراءة.

export const SendMessage = gql`
    mutation SendMessage($id: ID!, $sign: SignOnSend) {
        sendMessage(id: $id, sign: $sign) {
            id
            reference
            is_draft
        }
    }
`;

export const SetMessageStatus = gql`
    mutation SetMessageStatus($id: ID!, $status: String!) {
        setMessageStatus(id: $id, status: $status) {
            id
            status
            read_at
        }
    }
`;

export const ArchiveMessage = gql`
    mutation ArchiveMessage($id: ID!, $archived: Boolean!) {
        archiveMessage(id: $id, archived: $archived) {
            id
            sender_archived
        }
    }
`;

export const MarkMessageRead = gql`
    mutation MarkMessageRead($id: ID!) {
        markMessageRead(id: $id) {
            status
        }
    }
`;
