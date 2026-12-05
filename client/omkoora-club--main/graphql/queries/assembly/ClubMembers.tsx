import {gql} from "@apollo/client";

// «إضافة عضو موجود»: البحث في جمعية النادي نفسها، مع فريق كل عضو إن كان له فريق.
export const SearchClubMembers = gql`
    query SearchClubMembers($query: String!) {
        searchClubMembers(query: $query) {
            id
            first_name
            second_name
            third_name
            tribe
            card_number
            membership_number
            status
            team {
                id
                name
            }
            affiliations {
                role
                team {
                    id
                    name
                }
            }
        }
    }
`;

// عضو الجمعية العمومية بلا فريق يُضمّ إلى فريق من فرق النادي.
export const AttachMemberToTeam = gql`
    mutation AttachMemberToTeam($idAssembly: ID!, $idTeam: ID!) {
        attachMemberToTeam(idAssembly: $idAssembly, idTeam: $idTeam) {
            status
            message
        }
    }
`;
