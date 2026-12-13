import { gql } from "@apollo/client";

// القرارات والتوصيات ومتابعتها والتقارير — المرحلة الثالثة. الملف نفسه في لوحتي النادي والفريق.

const ROW = `
    id reference kind kindLabel text priority priorityLabel issued status statusLabel daysLate progress dueDate assignedAt
    awaitingClosure lastActivityAt responsible { name title hasAccount isMe } responsibleKey idAgendaItem agendaTitle
    idMeeting meetingReference meetingTitle meetingDate minutesReference pendingAction
    permissions { canEdit canDelete canUpdate canAssign canClose canReturn canCancel canReactivate canConvert }
`;

const FULL = `
    ${ROW}
    issuedAt closureRequestedAt closureRequesterName closedAt closerName owner minutesStatusLabel
    files { id label mime size_bytes isImage createdAt }
    updates { id kind status statusLabel progress note userName createdAt files { id label mime size_bytes isImage } }
    messages { id reference subject status createdAt team_receiver { id name } club_receiver { id name } }
`;

export const MeetingDecisions = gql`
    query MeetingDecisions($filter: DecisionFilter) {
        meetingDecisions(filter: $filter) { total items { ${ROW} } responsibles { key name } }
    }
`;

export const MeetingDecisionDetails = gql`
    query MeetingDecisionDetails($id: ID!) {
        meetingDecision(id: $id) { ${FULL} }
    }
`;

export const MeetingDecisionPeople = gql`
    query MeetingDecisionPeople($idMeeting: ID!) {
        meetingDecisionPeople(idMeeting: $idMeeting) { key group name title hasAccount }
    }
`;

export const MeetingDecisionFileLink = gql`
    query MeetingDecisionFileLink($id: ID!) {
        meetingDecisionFileLink(id: $id) { url expiresIn }
    }
`;

export const MeetingReport = gql`
    query MeetingReport($key: String!, $filter: ReportFilter) {
        meetingReport(key: $key, filter: $filter) {
            key title clubName clubLogo teamName teamLogo from to createdAt columns
            rows { idMeeting idDecision cells }
            summary { label value }
        }
    }
`;

export const MeetingSearchElsewhere = gql`
    query MeetingSearchElsewhere($search: String!) {
        meetingMinutesList(filter: { search: $search }) { total }
        meetingDecisions(filter: { search: $search }) { total }
    }
`;

export const SaveMeetingDecision = gql`
    mutation SaveMeetingDecision($idMeeting: ID!, $id: ID, $input: DecisionInput!, $files: [Upload]) {
        saveMeetingDecision(idMeeting: $idMeeting, id: $id, input: $input, files: $files) { ${FULL} }
    }
`;

export const DeleteMeetingDecision = gql`
    mutation DeleteMeetingDecision($id: ID!) {
        deleteMeetingDecision(id: $id)
    }
`;

export const DeleteMeetingDecisionFile = gql`
    mutation DeleteMeetingDecisionFile($id: ID!) {
        deleteMeetingDecisionFile(id: $id)
    }
`;

export const UpdateMeetingDecision = gql`
    mutation UpdateMeetingDecision($id: ID!, $input: DecisionUpdateInput!, $files: [Upload]) {
        updateMeetingDecision(id: $id, input: $input, files: $files) { ${FULL} }
    }
`;

export const AssignMeetingDecision = gql`
    mutation AssignMeetingDecision($id: ID!, $input: DecisionAssignInput!) {
        assignMeetingDecision(id: $id, input: $input) { ${FULL} }
    }
`;

export const CloseMeetingDecision = gql`
    mutation CloseMeetingDecision($id: ID!, $note: String) {
        closeMeetingDecision(id: $id, note: $note) { ${FULL} }
    }
`;

export const ReturnMeetingDecision = gql`
    mutation ReturnMeetingDecision($id: ID!, $note: String!) {
        returnMeetingDecision(id: $id, note: $note) { ${FULL} }
    }
`;

export const CancelMeetingDecision = gql`
    mutation CancelMeetingDecision($id: ID!, $reason: String!) {
        cancelMeetingDecision(id: $id, reason: $reason) { ${FULL} }
    }
`;

export const ReactivateMeetingDecision = gql`
    mutation ReactivateMeetingDecision($id: ID!, $reason: String!) {
        reactivateMeetingDecision(id: $id, reason: $reason) { ${FULL} }
    }
`;
