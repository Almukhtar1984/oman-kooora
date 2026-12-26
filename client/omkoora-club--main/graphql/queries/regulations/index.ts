import { gql } from "@apollo/client";

// اللوائح والأنظمة (العميل، 2026-12-24). الحقول مكتوبة كاملةً في كل وثيقة — لا مقاطع
// مركّبة — كي يتحقق منها tests/test-client-graphql.mjs في الخادم.

export const ClubRegulationsQuery = gql`
    query ClubRegulations($idClub: ID) {
        clubRegulations(idClub: $idClub) {
            id
            title
            description
            file
            version
            status
            published_at
            canEdit
            versions {
                id
                version
                file
                createdAt
            }
            createdAt
            updatedAt
        }
    }
`;

export const CreateClubRegulationMutation = gql`
    mutation CreateClubRegulation($content: contentClubRegulation!) {
        createClubRegulation(content: $content) {
            id
            status
            version
        }
    }
`;

export const UpdateClubRegulationMutation = gql`
    mutation UpdateClubRegulation($id: ID!, $content: contentClubRegulation!) {
        updateClubRegulation(id: $id, content: $content) {
            id
            status
            version
        }
    }
`;

export const SetClubRegulationStatusMutation = gql`
    mutation SetClubRegulationStatus($id: ID!, $status: String!) {
        setClubRegulationStatus(id: $id, status: $status) {
            id
            status
        }
    }
`;

export const DeleteClubRegulationMutation = gql`
    mutation DeleteClubRegulation($id: ID!) {
        deleteClubRegulation(id: $id) {
            status
        }
    }
`;
