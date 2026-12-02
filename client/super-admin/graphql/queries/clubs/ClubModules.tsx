import {gql} from "@apollo/client";

// أقسام النادي — السوبر أدمن وحده يحدّد ما يظهر للنادي وفرقه.
export const ClubModulePresets = gql`
    query ClubModulePresets {
        clubModulePresets {
            key
            label
            enabled
        }
    }
`;

export const SetClubModules = gql`
    mutation SetClubModules($idClub: ID!, $disabled: [String!]!) {
        setClubModules(idClub: $idClub, disabled: $disabled) {
            id
            disabled_modules
            modules_preset
            modules {
                key
                label
                hint
                enabled
            }
        }
    }
`;
