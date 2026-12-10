import {gql} from "@apollo/client";

// حذف مرفقٍ مكرّر أو خاطئ من «المرفقات الأخرى» لعضو (العميل، 2026-12-09).
export const DeleteMemberAttachment = gql`
    mutation DeleteMemberAttachment($id: ID!) {
        deleteMemberAttachment(id: $id) {
            status
        }
    }
`;

// صورة البطاقة المدنية القديمة تُحذف من سجلّ العضو (العميل، 2026-12-10).
export const RemoveMemberDocument = gql`
    mutation RemoveMemberDocument($idAssembly: ID!, $field: String!) {
        removeMemberDocument(idAssembly: $idAssembly, field: $field) {
            status
        }
    }
`;
