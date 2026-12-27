import { gql } from "@apollo/client";

// العضوية الموحّدة: صفّ واحد لكل شخص، يحمل تصنيفاته كلها.
export const ClubMembership = gql`
    query ClubMembership(
        $kind: String, $status: String, $subscription: String, $search: String,
        $sort: String, $direction: String, $page: Int, $limit: Int
    ) {
        clubMembership(
            kind: $kind, status: $status, subscription: $subscription, search: $search,
            sort: $sort, direction: $direction, page: $page, limit: $limit
        ) {
            total
            unregistered
            unregisteredWithoutCard
            page
            limit
            counts { kind label count }
            rows {
                id
                kind
                label
                status
                full_name
                card_number
                phone
                membership_number
                membership_date
                subscription
                registered
                team_id
                team_name
                transfer_gap
                transfer_in
            }
        }
    }
`;

// «فتح طلب عضوية» لمن انتقل إلى النادي انتقالاً دائماً ولم تُفتح عضويته (2026-12-27).
export const OpenTransferMembership = gql`
    mutation OpenTransferMembership($id_transfer: ID!) {
        openTransferMembership(id_transfer: $id_transfer) {
            status
            message
        }
    }
`;

// «السابقون»: من انتقل من النادي انتقالاً دائماً — سجلّاتهم باقية بأرقامها، ولا يُعدّون.
export const ClubFormerMembers = gql`
    query ClubFormerMembers($idClub: ID) {
        allAssemblyClub(idClub: $idClub, former: true) {
            id
            first_name
            second_name
            third_name
            tribe
            card_number
            membership_number
            left_at
            leftToClubName
        }
    }
`;

// القائمة نفسها كاملةً بمرشّحاتها وترتيبها، لملف Excel.
export const ClubMembershipExport = gql`
    query ClubMembershipExport(
        $kind: String, $status: String, $subscription: String, $search: String, $sort: String, $direction: String
    ) {
        clubMembershipExport(
            kind: $kind, status: $status, subscription: $subscription, search: $search, sort: $sort, direction: $direction
        ) {
            id
            label
            status
            full_name
            card_number
            phone
            date_birth
            type
            membership_number
            membership_date
            subscription_date
            subscription
            team_name
        }
    }
`;
