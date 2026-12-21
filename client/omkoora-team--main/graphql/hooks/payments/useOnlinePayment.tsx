import { MutationTuple, useMutation, useQuery } from "@apollo/client";
import { OnlinePayment, OnlinePaymentAvailable, RefreshOnlinePayment, StartOnlinePayment } from "../../";

export const useOnlinePaymentAvailable = () =>
    useQuery<{ onlinePaymentAvailable: boolean }>(OnlinePaymentAvailable, { fetchPolicy: "cache-and-network" });

export const useStartOnlinePayment = (): MutationTuple<any, { idPayment: string }> =>
    useMutation<any, { idPayment: string }>(StartOnlinePayment);

export const useOnlinePayment = (ref: string | null, pollInterval = 0) =>
    useQuery<any, { ref: string }>(OnlinePayment, {
        variables: { ref: ref || "" }, skip: !ref, fetchPolicy: "network-only", pollInterval,
    });

export const useRefreshOnlinePayment = (): MutationTuple<any, { ref: string }> =>
    useMutation<any, { ref: string }>(RefreshOnlinePayment);
