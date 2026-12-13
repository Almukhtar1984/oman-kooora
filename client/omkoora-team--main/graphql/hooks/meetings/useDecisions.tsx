import { useLazyQuery, useMutation, useQuery } from "@apollo/client";
import {
    AssignMeetingDecision, CancelMeetingDecision, CloseMeetingDecision, DeleteMeetingDecision, DeleteMeetingDecisionFile,
    MeetingDecisionDetails, MeetingDecisionFileLink, MeetingDecisionPeople, MeetingDecisions, MeetingReport, MeetingSearchElsewhere,
    ReactivateMeetingDecision, ReturnMeetingDecision, SaveMeetingDecision, UpdateMeetingDecision,
} from "../../";

// القرارات والتوصيات — الملف نفسه في لوحتي النادي والفريق.

export const useMeetingDecisions = (filter: Record<string, unknown>) =>
    useQuery(MeetingDecisions, { variables: { filter }, fetchPolicy: "cache-and-network" });

export const useMeetingDecision = (id?: string | null) =>
    useQuery(MeetingDecisionDetails, { variables: { id }, skip: !id, fetchPolicy: "cache-and-network" });

export const useMeetingDecisionPeople = (idMeeting?: string | null, skip = false) =>
    useQuery(MeetingDecisionPeople, { variables: { idMeeting }, skip: skip || !idMeeting, fetchPolicy: "cache-and-network" });

export const useMeetingDecisionFileLink = () => useLazyQuery(MeetingDecisionFileLink, { fetchPolicy: "no-cache" });

export const useMeetingReport = () => useLazyQuery(MeetingReport, { fetchPolicy: "network-only" });

/** عدد ما يطابق البحث في المحاضر والقرارات — وثيقة العميل، القسم 12: «بحث شامل». */
export const useMeetingSearchElsewhere = (search: string) =>
    useQuery(MeetingSearchElsewhere, { variables: { search }, skip: !search, fetchPolicy: "cache-and-network" });

// العملية تعيد القرار نفسه فتُحدَّث شاشته؛ وهذه ما يتغيّر معه: الاجتماع وسجلّه ومحضره، والقائمة والمؤشرات.
const around = { refetchQueries: ["MeetingDetails", "MeetingMinutes", "MeetingDecisions", "MeetingDashboard"] };
const waiting = { ...around, awaitRefetchQueries: true };

export const useSaveMeetingDecision = () => useMutation(SaveMeetingDecision, waiting);
export const useDeleteMeetingDecision = () => useMutation(DeleteMeetingDecision, waiting);
export const useDeleteMeetingDecisionFile = () => useMutation(DeleteMeetingDecisionFile, { refetchQueries: ["MeetingDecisionDetails", ...around.refetchQueries] });
export const useUpdateMeetingDecision = () => useMutation(UpdateMeetingDecision, around);
export const useAssignMeetingDecision = () => useMutation(AssignMeetingDecision, around);
export const useCloseMeetingDecision = () => useMutation(CloseMeetingDecision, around);
export const useReturnMeetingDecision = () => useMutation(ReturnMeetingDecision, around);
export const useCancelMeetingDecision = () => useMutation(CancelMeetingDecision, around);
export const useReactivateMeetingDecision = () => useMutation(ReactivateMeetingDecision, around);
