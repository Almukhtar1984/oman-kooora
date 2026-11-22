import {gql} from "@apollo/client";

// المنصب (مجلس الإدارة) أو الصفة (الجهاز الفني) لمن صُنّف قبل أن تُطلب التفاصيل.
export const SetMemberRole = gql`
    mutation SetMemberRole($id: ID!, $type: String!, $classification: String!) {
        setMemberRole(id: $id, type: $type, classification: $classification) {
            status
        }
    }
`;
