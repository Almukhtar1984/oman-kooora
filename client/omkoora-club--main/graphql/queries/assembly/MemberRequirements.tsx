import {gql} from "@apollo/client";

// ما يطلبه النادي من مرفقات عند «تسجيل عضو جديد» (العميل، 2026-12-06:
// «خلي النادي هو يكتب ايش المرفقات»). النادي يكتبها، والفريق يُرفق لكلٍّ منها ملفاً.
export const MemberAttachmentRequirements = gql`
    query MemberAttachmentRequirements($idClub: ID) {
        memberAttachmentRequirements(idClub: $idClub)
    }
`;

export const SetMemberAttachmentRequirements = gql`
    mutation SetMemberAttachmentRequirements($items: [String!]!, $idClub: ID) {
        setMemberAttachmentRequirements(items: $items, idClub: $idClub)
    }
`;
