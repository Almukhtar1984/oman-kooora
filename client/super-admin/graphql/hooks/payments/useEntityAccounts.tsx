import { MutationTuple, useMutation, useQuery } from "@apollo/client";
import { ENTITY_PAYMENT_ACCOUNTS, MARK_MY_NOTIFICATIONS_READ, MY_NOTIFICATIONS, SET_PAYMENT_ACCOUNT_SUSPENDED } from "../../";

export const useEntityPaymentAccounts = () => useQuery(ENTITY_PAYMENT_ACCOUNTS, { fetchPolicy: "network-only" });

export const useSetPaymentAccountSuspended = (): MutationTuple<any, { id: string; suspended: boolean; reason?: string | null }> =>
    useMutation(SET_PAYMENT_ACCOUNT_SUSPENDED);

export const useMyNotifications = () => useQuery(MY_NOTIFICATIONS, { fetchPolicy: "network-only" });

export const useMarkMyNotificationsRead = (): MutationTuple<any, Record<string, never>> => useMutation(MARK_MY_NOTIFICATIONS_READ);
