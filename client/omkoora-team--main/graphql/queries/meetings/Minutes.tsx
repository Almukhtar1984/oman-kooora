import { gql } from "@apollo/client";
import { DOCUMENT, SUBMISSION } from "./minutesFields";

// محاضر الاجتماعات — المرحلة الثانية. الملف نفسه في لوحتي النادي والفريق.

const MINUTES = `
    id idMeeting reference status statusLabel version revision canSeeWorking
    bodyHtml closingNotes endedAt authorName submittedAt submitterName reviewedAt reviewerName
    approvedAt approverName reopenReason updatedAt pendingAction
    permissions { canWrite canReturn canForward canApprove canReopen canDelete canComment canSign signsWithStamp }
    versions { id version approvedAt approverName changeReason changes }
    notes { id kind version body userName createdAt }
    canSendToClub
    clubSubmissions { ${SUBMISSION} }
    document { ${DOCUMENT} }
`;

export const MeetingMinutes = gql`
    query MeetingMinutes($idMeeting: ID!) {
        meetingMinutes(idMeeting: $idMeeting) { ${MINUTES} }
    }
`;

export const MeetingMinutesVersion = gql`
    query MeetingMinutesVersion($id: ID!) {
        meetingMinutesVersion(id: $id) { ${DOCUMENT} }
    }
`;

export const MeetingMinutesList = gql`
    query MeetingMinutesList($filter: MinutesFilter) {
        meetingMinutesList(filter: $filter) {
            total
            items {
                id reference status statusLabel version pendingAction approvedAt approverName updatedAt
                clubSubmission { id version status statusLabel }
                meeting {
                    id reference subject meeting_date weekday chairName secretaryName
                    meetingType { id name }
                    club { id name }
                    team { id name }
                }
            }
        }
    }
`;

export const CreateMeetingMinutes = gql`
    mutation CreateMeetingMinutes($idMeeting: ID!) {
        createMeetingMinutes(idMeeting: $idMeeting) { ${MINUTES} }
    }
`;

export const SaveMeetingMinutes = gql`
    mutation SaveMeetingMinutes($id: ID!, $revision: Int!, $input: MinutesInput!) {
        saveMeetingMinutes(id: $id, revision: $revision, input: $input) { ${MINUTES} }
    }
`;

export const SubmitMeetingMinutes = gql`
    mutation SubmitMeetingMinutes($id: ID!, $revision: Int!) {
        submitMeetingMinutes(id: $id, revision: $revision) { ${MINUTES} }
    }
`;

export const ReturnMeetingMinutes = gql`
    mutation ReturnMeetingMinutes($id: ID!, $revision: Int!, $note: String!) {
        returnMeetingMinutes(id: $id, revision: $revision, note: $note) { ${MINUTES} }
    }
`;

export const ForwardMeetingMinutes = gql`
    mutation ForwardMeetingMinutes($id: ID!, $revision: Int!) {
        forwardMeetingMinutes(id: $id, revision: $revision) { ${MINUTES} }
    }
`;

export const ApproveMeetingMinutes = gql`
    mutation ApproveMeetingMinutes($id: ID!, $revision: Int!) {
        approveMeetingMinutes(id: $id, revision: $revision) { ${MINUTES} }
    }
`;

export const ReopenMeetingMinutes = gql`
    mutation ReopenMeetingMinutes($id: ID!, $revision: Int!, $reason: String!) {
        reopenMeetingMinutes(id: $id, revision: $revision, reason: $reason) { ${MINUTES} }
    }
`;

export const DeleteMeetingMinutes = gql`
    mutation DeleteMeetingMinutes($id: ID!) {
        deleteMeetingMinutes(id: $id)
    }
`;

export const AddMeetingMinutesNote = gql`
    mutation AddMeetingMinutesNote($id: ID!, $body: String!) {
        addMeetingMinutesNote(id: $id, body: $body) { ${MINUTES} }
    }
`;

export const SignMeetingMinutes = gql`
    mutation SignMeetingMinutes($id: ID!, $idVersion: ID!, $pin: String!) {
        signMeetingMinutes(id: $id, idVersion: $idVersion, pin: $pin) { ${MINUTES} }
    }
`;

export const SaveMinutesSigners = gql`
    mutation SaveMinutesSigners($idMeetingType: ID!, $signers: [String!]!) {
        saveMinutesSigners(idMeetingType: $idMeetingType, signers: $signers) { id minutesSigners }
    }
`;

export const SendMinutesToClub = gql`
    mutation SendMinutesToClub($id: ID!, $idVersion: ID!) {
        sendMinutesToClub(id: $id, idVersion: $idVersion) { ${MINUTES} }
    }
`;
