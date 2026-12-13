import { gql } from "@apollo/client";
import { DOCUMENT, SUBMISSION } from "./minutesFields";

// محاضر الفرق الواردة إلى النادي (طلب العميل 2026-12-13): الفريق يرسل نسخته المعتمدة،
// والنادي يستلمها ويراجعها ويعتمدها أو يعيدها. الملف نفسه في لوحتي النادي والفريق.

const TEAM_MINUTES = `
    id beingRevised
    submission { ${SUBMISSION} }
    others { ${SUBMISSION} }
    permissions { canReview canApprove canReturn }
`;

export const TeamMinutesList = gql`
    query TeamMinutesList($filter: TeamMinutesFilter) {
        teamMinutesList(filter: $filter) {
            total
            counts { total open unread approved returned }
            teams { id name total open }
            items { ${SUBMISSION} }
        }
    }
`;

export const TeamMinutes = gql`
    query TeamMinutes($id: ID!) {
        teamMinutes(id: $id) { ${TEAM_MINUTES} document { ${DOCUMENT} } }
    }
`;

export const TeamMinutesFileLink = gql`
    query TeamMinutesFileLink($id: ID!, $idFile: ID!) {
        teamMinutesFileLink(id: $id, idFile: $idFile) { url expiresIn }
    }
`;

export const ReceiveTeamMinutes = gql`
    mutation ReceiveTeamMinutes($id: ID!) {
        receiveTeamMinutes(id: $id) { ${TEAM_MINUTES} }
    }
`;

export const ReviewTeamMinutes = gql`
    mutation ReviewTeamMinutes($id: ID!) {
        reviewTeamMinutes(id: $id) { ${TEAM_MINUTES} }
    }
`;

export const ApproveTeamMinutes = gql`
    mutation ApproveTeamMinutes($id: ID!) {
        approveTeamMinutes(id: $id) { ${TEAM_MINUTES} }
    }
`;

export const ReturnTeamMinutes = gql`
    mutation ReturnTeamMinutes($id: ID!, $note: String!) {
        returnTeamMinutes(id: $id, note: $note) { ${TEAM_MINUTES} }
    }
`;
