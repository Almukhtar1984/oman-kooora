import { gql } from "@apollo/client";

// نظام الاجتماعات (وثيقة العميل 2026-12-10) — الملف نفسه في لوحتي النادي والفريق.
// الخادم يحصر كل شيء في نادي المستدعي أو فريقه، ويقول ما يحقّ له (permissions).

export const MeetingDashboard = gql`
    query MeetingDashboard {
        meetingDashboard {
            total upcoming held postponed cancelled thisMonth pendingInvitations
            minutesDraft minutesPending minutesApproved minutesMine
            receivesTeamMinutes teamMinutesWaiting
            decisions { total new inProgress completed late cancelled closing mine assigned }
            canView canCreate canManageTypes canWrite
            nextMeeting { id reference subject meeting_date weekday start_time end_time location mode modeLabel }
        }
    }
`;

export const MeetingsList = gql`
    query MeetingsList($filter: MeetingFilter) {
        meetings(filter: $filter) {
            total
            items {
                id reference subject names_attending isLegacy status statusLabel status_reason
                meeting_date weekday start_time end_time location mode modeLabel isUpcoming createdAt
                chairName secretaryName
                meetingType { id name }
                attendance { invited accepted declined pending present absent excused unmarked }
                myParticipation { id response }
                minutes { id reference status statusLabel version }
            }
        }
    }
`;

export const MyMeetingInvitations = gql`
    query MyMeetingInvitations($pendingOnly: Boolean) {
        myMeetingInvitations(pendingOnly: $pendingOnly) {
            id reference subject isLegacy status statusLabel status_reason
            meeting_date weekday start_time end_time location mode modeLabel remote_link isUpcoming createdAt
            chairName
            meetingType { id name }
            club { id name }
            team { id name }
            attendance { invited accepted declined pending present absent excused unmarked }
            myParticipation { id role roleLabel response responseLabel response_note invited_at }
            permissions { canRespond }
        }
    }
`;

export const MeetingsToWrite = gql`
    query MeetingsToWrite($purpose: String!) {
        meetingsToWrite(purpose: $purpose) {
            state
            meeting { id reference subject meeting_date weekday start_time meetingType { id name } }
        }
    }
`;

export const MeetingDetails = gql`
    query MeetingDetails($id: ID) {
        meeting(id: $id) {
            id reference subject names_attending isLegacy ownerType status statusLabel status_reason
            meeting_date weekday start_time end_time location mode modeLabel remote_link notes isUpcoming
            invitations_sent_at createdAt
            chairName secretaryName
            meetingType { id name }
            committee { id name }
            club { id name }
            team { id name }
            participants {
                id role roleLabel source sourceLabel source_id name title hasAccount isMe invited_at
                response responseLabel response_note responded_at
                attendance attendanceLabel check_in check_out attendance_note
            }
            attendance { invited accepted declined pending present absent excused unmarked }
            myParticipation { id role response responseLabel response_note invited_at }
            agendaItems {
                id sort_order title description discussion updatedAt
                files { id label mime size_bytes isImage createdAt }
            }
            files { id label mime size_bytes isImage createdAt }
            attachment { id content }
            permissions { canEdit canDelete canInvite canAttend attendanceHint canRespond lockReason canCreateMinutes minutesBlocker canAddDecision decisionsBlocker }
            decisions {
                id reference kind kindLabel text priority priorityLabel issued status statusLabel daysLate progress dueDate awaitingClosure
                idAgendaItem agendaTitle responsibleKey responsible { name title hasAccount isMe } permissions { canEdit canDelete }
            }
            minutes { id reference status statusLabel version }
            log { id action summary user_name createdAt }
        }
    }
`;

// forCreate: ما يُختار في «اجتماع جديد» — في نطاق اجتماعات الحساب وحده (القسم 16).
export const MeetingTypes = gql`
    query MeetingTypes($forCreate: Boolean) {
        meetingTypes(forCreate: $forCreate) { id name code isDefault minutesSigners }
    }
`;

export const MeetingCommittees = gql`
    query MeetingCommittees($forCreate: Boolean) {
        meetingCommittees(forCreate: $forCreate) { id name }
    }
`;

export const MeetingAccess = gql`
    query MeetingAccess {
        meetingAccess
    }
`;

export const MeetingPeople = gql`
    query MeetingPeople {
        meetingPeople { key source sourceLabel source_id name title hasAccount }
    }
`;

export const MeetingFileLink = gql`
    query MeetingFileLink($id: ID!) {
        meetingFileLink(id: $id) { url expiresIn }
    }
`;

export const ScheduleMeeting = gql`
    mutation ScheduleMeeting($input: MeetingInput!, $files: [Upload], $sendInvitations: Boolean) {
        scheduleMeeting(input: $input, files: $files, sendInvitations: $sendInvitations) { id reference }
    }
`;

export const EditMeeting = gql`
    mutation EditMeeting($id: ID!, $input: MeetingInput!, $files: [Upload]) {
        editMeeting(id: $id, input: $input, files: $files) { id reference }
    }
`;

export const SetMeetingStatus = gql`
    mutation SetMeetingStatus($id: ID!, $status: String!, $reason: String) {
        setMeetingStatus(id: $id, status: $status, reason: $reason) { id status statusLabel status_reason }
    }
`;

export const SendMeetingInvitations = gql`
    mutation SendMeetingInvitations($id: ID!) {
        sendMeetingInvitations(id: $id) { sent withoutAccount meeting { id invitations_sent_at } }
    }
`;

export const RespondMeetingInvitation = gql`
    mutation RespondMeetingInvitation($idParticipant: ID!, $response: String!, $note: String) {
        respondMeetingInvitation(idParticipant: $idParticipant, response: $response, note: $note) {
            id response responseLabel response_note responded_at
        }
    }
`;

export const RecordMeetingAttendance = gql`
    mutation RecordMeetingAttendance($id: ID!, $entries: [MeetingAttendanceInput!]!) {
        recordMeetingAttendance(id: $id, entries: $entries) { id status statusLabel }
    }
`;

export const SaveMeetingAgendaItem = gql`
    mutation SaveMeetingAgendaItem($idMeeting: ID!, $id: ID, $input: MeetingAgendaItemInput!, $files: [Upload]) {
        saveMeetingAgendaItem(idMeeting: $idMeeting, id: $id, input: $input, files: $files) { id sort_order title }
    }
`;

export const DeleteMeetingAgendaItem = gql`
    mutation DeleteMeetingAgendaItem($id: ID!) {
        deleteMeetingAgendaItem(id: $id)
    }
`;

export const ReorderMeetingAgenda = gql`
    mutation ReorderMeetingAgenda($idMeeting: ID!, $ids: [ID!]!) {
        reorderMeetingAgenda(idMeeting: $idMeeting, ids: $ids) { id sort_order }
    }
`;

export const AddMeetingFiles = gql`
    mutation AddMeetingFiles($idMeeting: ID!, $idAgendaItem: ID, $files: [Upload!]!) {
        addMeetingFiles(idMeeting: $idMeeting, idAgendaItem: $idAgendaItem, files: $files) { id label }
    }
`;

export const DeleteMeetingFile = gql`
    mutation DeleteMeetingFile($id: ID!) {
        deleteMeetingFile(id: $id)
    }
`;

export const SaveMeetingType = gql`
    mutation SaveMeetingType($id: ID, $name: String!) {
        saveMeetingType(id: $id, name: $name) { id name code isDefault }
    }
`;

export const DeleteMeetingType = gql`
    mutation DeleteMeetingType($id: ID!) {
        deleteMeetingType(id: $id)
    }
`;

export const DeleteMeeting = gql`
    mutation DeleteMeeting($id: ID!) {
        deleteMeeting(id: $id) { status }
    }
`;
