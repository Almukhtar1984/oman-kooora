import { useLazyQuery, useMutation, useQuery } from "@apollo/client";
import {
    AddMeetingMinutesNote, ApproveMeetingMinutes, CreateMeetingMinutes, DeleteMeetingMinutes, ForwardMeetingMinutes,
    MeetingMinutes, MeetingMinutesList, MeetingMinutesVersion, ReopenMeetingMinutes, ReturnMeetingMinutes,
    SaveMeetingMinutes, SaveMinutesSigners, SendMinutesToClub, SignMeetingMinutes, SubmitMeetingMinutes,
} from "../../";

// محاضر الاجتماعات — الملف نفسه في لوحتي النادي والفريق.

export const useMeetingMinutes = (idMeeting?: string | null, skip = false) =>
    useQuery(MeetingMinutes, { variables: { idMeeting }, skip: skip || !idMeeting, fetchPolicy: "cache-and-network" });

export const useMeetingMinutesVersion = () => useLazyQuery(MeetingMinutesVersion, { fetchPolicy: "network-only" });

export const useMeetingMinutesList = (filter: Record<string, unknown>) =>
    useQuery(MeetingMinutesList, { variables: { filter }, fetchPolicy: "cache-and-network" });

// العملية تعيد المحضر نفسه فتُحدَّث شاشته؛ وهذه ما يتغيّر معه: قفل الاجتماع وسجلّه، والقائمة والمؤشرات.
const around = { refetchQueries: ["MeetingDetails", "MeetingMinutesList", "MeetingDashboard"] };
const appearing = { refetchQueries: ["MeetingMinutes", ...around.refetchQueries], awaitRefetchQueries: true };

export const useCreateMeetingMinutes = () => useMutation(CreateMeetingMinutes, appearing);
export const useDeleteMeetingMinutes = () => useMutation(DeleteMeetingMinutes, appearing);
export const useSaveMeetingMinutes = () => useMutation(SaveMeetingMinutes, around);
export const useSubmitMeetingMinutes = () => useMutation(SubmitMeetingMinutes, around);
export const useReturnMeetingMinutes = () => useMutation(ReturnMeetingMinutes, around);
export const useForwardMeetingMinutes = () => useMutation(ForwardMeetingMinutes, around);
export const useApproveMeetingMinutes = () => useMutation(ApproveMeetingMinutes, around);
export const useReopenMeetingMinutes = () => useMutation(ReopenMeetingMinutes, around);
export const useAddMeetingMinutesNote = () => useMutation(AddMeetingMinutesNote, around);
export const useSignMeetingMinutes = () => useMutation(SignMeetingMinutes, around);
export const useSendMinutesToClub = () => useMutation(SendMinutesToClub, around);
export const useSaveMinutesSigners = () => useMutation(SaveMinutesSigners, { refetchQueries: ["MeetingTypes"] });
