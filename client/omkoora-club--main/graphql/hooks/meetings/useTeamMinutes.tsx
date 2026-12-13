import { useLazyQuery, useMutation, useQuery } from "@apollo/client";
import { ApproveTeamMinutes, ReceiveTeamMinutes, ReturnTeamMinutes, ReviewTeamMinutes, TeamMinutes, TeamMinutesFileLink, TeamMinutesList } from "../../";

// محاضر الفرق الواردة إلى النادي — الملف نفسه في لوحتي النادي والفريق.

export const useTeamMinutesList = (filter: Record<string, unknown>) =>
    useQuery(TeamMinutesList, { variables: { filter }, fetchPolicy: "cache-and-network" });

export const useTeamMinutes = (id?: string | null) =>
    useQuery(TeamMinutes, { variables: { id }, skip: !id, fetchPolicy: "cache-and-network" });

export const useTeamMinutesFileLink = () => useLazyQuery(TeamMinutesFileLink, { fetchPolicy: "no-cache" });

// العملية تعيد المحضر نفسه فتُحدَّث شاشته؛ وهذه القائمة والمؤشر.
const around = { refetchQueries: ["TeamMinutesList", "MeetingDashboard"] };
export const useReceiveTeamMinutes = () => useMutation(ReceiveTeamMinutes, around);
export const useReviewTeamMinutes = () => useMutation(ReviewTeamMinutes, around);
export const useApproveTeamMinutes = () => useMutation(ApproveTeamMinutes, around);
export const useReturnTeamMinutes = () => useMutation(ReturnTeamMinutes, around);
