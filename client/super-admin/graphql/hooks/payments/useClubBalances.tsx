import { MutationTuple, useMutation, useQuery } from "@apollo/client";
import { ADD_CLUB_PAYOUT, CANCEL_CLUB_PAYOUT, CLUB_BALANCES, CLUB_STATEMENT } from "../../";
import type { GatewayMode } from "./usePaymentGateway";

export interface ClubPayoutContent {
    id_club: string;
    mode: GatewayMode;
    amount: number;
    fees?: number;
    // yyyy-MM-dd
    transferred_at: string;
    bank_reference?: string;
    note?: string;
    attachment?: File | null;
}

export const useClubBalances = (mode: GatewayMode) =>
    useQuery(CLUB_BALANCES, { variables: { mode }, fetchPolicy: "network-only" });

export const useClubStatement = (idClub: string | null, mode: GatewayMode) =>
    useQuery(CLUB_STATEMENT, { variables: { id_club: idClub, mode }, skip: !idClub, fetchPolicy: "network-only" });

export const useAddClubPayout = (): MutationTuple<any, { content: ClubPayoutContent }> => useMutation(ADD_CLUB_PAYOUT);

export const useCancelClubPayout = (): MutationTuple<any, { id: string; reason: string }> => useMutation(CANCEL_CLUB_PAYOUT);
