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
            }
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
