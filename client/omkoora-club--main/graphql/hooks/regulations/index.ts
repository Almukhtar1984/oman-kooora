import { useLazyQuery, useMutation } from "@apollo/client";
import {
    ClubRegulationsQuery,
    CreateClubRegulationMutation,
    DeleteClubRegulationMutation,
    SetClubRegulationStatusMutation,
    UpdateClubRegulationMutation,
} from "../../queries/regulations";

// اللوائح تُقرأ من الخادم في كل فتح: يعدّلها حسابٌ آخر في النادي، والذاكرة المؤقتة لا تعرف.
// وكل كتابة تعيد قراءة القائمة.
const refetch = { refetchQueries: [ClubRegulationsQuery], awaitRefetchQueries: true };

export const useClubRegulations = () => useLazyQuery(ClubRegulationsQuery, { fetchPolicy: "network-only" });
export const useCreateClubRegulation = () => useMutation(CreateClubRegulationMutation, refetch);
export const useUpdateClubRegulation = () => useMutation(UpdateClubRegulationMutation, refetch);
export const useSetClubRegulationStatus = () => useMutation(SetClubRegulationStatusMutation, refetch);
export const useDeleteClubRegulation = () => useMutation(DeleteClubRegulationMutation, refetch);
