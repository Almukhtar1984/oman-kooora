import { useLazyQuery, useMutation, useQuery } from "@apollo/client";
import {
    AddMeetingFiles, DeleteMeeting, DeleteMeetingAgendaItem, DeleteMeetingFile, DeleteMeetingType, EditMeeting,
    MeetingAccess, MeetingCommittees, MeetingDashboard, MeetingDetails, MeetingFileLink, MeetingPeople, MeetingTypes, MeetingsList, MeetingsToWrite, MyMeetingInvitations,
    RecordMeetingAttendance, ReorderMeetingAgenda, RespondMeetingInvitation, SaveMeetingAgendaItem, SaveMeetingType,
    ScheduleMeeting, SendMeetingInvitations, SetMeetingStatus,
} from "../../";

// نظام الاجتماعات — الملف نفسه في لوحتي النادي والفريق.

/** ما يتغيّر بعد أي عملية على اجتماع: القائمة واللوحة والتفاصيل والدعوات. */
export const MEETING_REFETCH = ["MeetingsList", "MeetingDashboard", "MeetingDetails", "MyMeetingInvitations"];

export const useMeetingDashboard = () =>
    useQuery(MeetingDashboard, { fetchPolicy: "cache-and-network" });

export const useMeetingsList = (filter: Record<string, unknown>, skip = false) =>
    useQuery(MeetingsList, { variables: { filter }, fetchPolicy: "cache-and-network", skip });

export const useMyMeetingInvitations = (pendingOnly = false, skip = false) =>
    useQuery(MyMeetingInvitations, { variables: { pendingOnly }, fetchPolicy: "cache-and-network", skip });

/** اجتماعاتٌ يكتب المستخدم قراراتها أو محضرها — لاختيار أحدها من الصفحة العامة. */
export const useMeetingsToWrite = (purpose: "decisions" | "minutes") =>
    useQuery(MeetingsToWrite, { variables: { purpose }, fetchPolicy: "cache-and-network" });

export const useMeetingDetails = (id?: string | null) =>
    useQuery(MeetingDetails, { variables: { id }, skip: !id, fetchPolicy: "cache-and-network" });

export const useMeetingTypes = (skip = false, forCreate = false) =>
    useQuery(MeetingTypes, { fetchPolicy: "cache-and-network", skip, variables: forCreate ? { forCreate: true } : {} });
export const useMeetingCommittees = (skip = false, forCreate = false) =>
    useQuery(MeetingCommittees, { fetchPolicy: "cache-and-network", skip, variables: forCreate ? { forCreate: true } : {} });
/** لبند «الاجتماعات» في القائمة: من دُعي أو كُلّف بلا صلاحية «عرض». */
export const useMeetingAccess = (skip = false) => useQuery(MeetingAccess, { skip });
export const useMeetingPeople = (skip = false) => useQuery(MeetingPeople, { fetchPolicy: "cache-and-network", skip });
export const useMeetingFileLink = () => useLazyQuery(MeetingFileLink, { fetchPolicy: "no-cache" });

const withRefetch = { refetchQueries: MEETING_REFETCH, awaitRefetchQueries: true };

export const useScheduleMeeting = () => useMutation(ScheduleMeeting, withRefetch);
export const useEditMeeting = () => useMutation(EditMeeting, withRefetch);
export const useSetMeetingStatus = () => useMutation(SetMeetingStatus, withRefetch);
export const useSendMeetingInvitations = () => useMutation(SendMeetingInvitations, withRefetch);
export const useRespondMeetingInvitation = () => useMutation(RespondMeetingInvitation, withRefetch);
export const useRecordMeetingAttendance = () => useMutation(RecordMeetingAttendance, withRefetch);
export const useSaveMeetingAgendaItem = () => useMutation(SaveMeetingAgendaItem, withRefetch);
export const useDeleteMeetingAgendaItem = () => useMutation(DeleteMeetingAgendaItem, withRefetch);
export const useReorderMeetingAgenda = () => useMutation(ReorderMeetingAgenda, withRefetch);
export const useAddMeetingFiles = () => useMutation(AddMeetingFiles, withRefetch);
export const useDeleteMeetingFile = () => useMutation(DeleteMeetingFile, withRefetch);
export const useDeleteMeeting = () => useMutation(DeleteMeeting, { refetchQueries: ["MeetingsList", "MeetingDashboard", "MyMeetingInvitations"] });
export const useSaveMeetingType = () => useMutation(SaveMeetingType, { refetchQueries: ["MeetingTypes"] });
export const useDeleteMeetingType = () => useMutation(DeleteMeetingType, { refetchQueries: ["MeetingTypes"] });
