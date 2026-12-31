import { MutationTuple, QueryResult, useMutation, useQuery } from "@apollo/client";
import {
    ClubRenewals, ExtendRenewal, SaveRenewalDays, SendRenewalReminders, WaiveRenewal, WithdrawRenewalReminder,
} from "../../";

// كل فعلٍ يعيد قراءة القائمة: الحال تتغيّر في الخادم (القفل يُفتح، والمطالبة تُعتمد).
const refetch = { refetchQueries: ["ClubRenewals"], awaitRefetchQueries: true };

type YearVariables = { year?: number | null };

export const useClubRenewals = (year: number | null): QueryResult<any, YearVariables> =>
    useQuery<any, YearVariables>(ClubRenewals, { variables: { year }, fetchPolicy: "cache-and-network" });

export type RenewalReminderContent = { year: number; amount?: number; days?: number; lock?: boolean; note?: string };

export const useSendRenewalReminders = (): MutationTuple<any, { content: RenewalReminderContent; idTeams: string[] }> =>
    useMutation(SendRenewalReminders, refetch);

export const useExtendRenewal = (): MutationTuple<any, { id: string; days: number }> => useMutation(ExtendRenewal, refetch);

export const useWaiveRenewal = (): MutationTuple<any, { id: string; reason: string }> => useMutation(WaiveRenewal, refetch);

export const useWithdrawRenewalReminder = (): MutationTuple<any, { id: string; reason?: string }> =>
    useMutation(WithdrawRenewalReminder, refetch);

export const useSaveRenewalDays = (): MutationTuple<any, { days: number }> => useMutation(SaveRenewalDays, refetch);
