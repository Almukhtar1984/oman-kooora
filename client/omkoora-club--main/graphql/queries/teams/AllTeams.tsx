import {gql} from "@apollo/client";

export const AllTeams = gql`
    query AllTeam($idClub: ID) {
        allTeam(idClub: $idClub) {
            id
            name
            category
            logo
            phone
            manager_name
            president_name
            president_source
            activities
            account_status
            registration_start
            registration_end
            code
            enableAddPlayer
            createdAt
            updatedAt

            admin {
                id
                email
                person {
                    id
                    personal_picture
                    first_name
                    second_name
                    third_name
                    tribe
                    member {
                        id
                    }
                }
            }
        }
    }
`;