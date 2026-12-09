import {gql} from "@apollo/client";

// حذف مرفقٍ مكرّر أو خاطئ من «المرفقات الأخرى» لعضو (العميل، 2026-12-09).
export const DeleteMemberAttachment = gql`
    mutation DeleteMemberAttachment($id: ID!) {
        deleteMemberAttachment(id: $id) {
            status
        }
    }
`;
