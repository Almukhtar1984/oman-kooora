import {useMutation, useQuery} from "@apollo/client";
import {PublicCollection, RefreshCollectionPayment, StartCollectionPayment} from "../../queries/pay";

export const usePublicCollection = (token: string | null, pollInterval = 0) =>
    useQuery<any, { token: string }>(PublicCollection, {
        variables: { token: token || "" }, skip: !token, fetchPolicy: "network-only", pollInterval,
    });

export const useStartCollectionPayment = () =>
    useMutation<any, { token: string; amount?: number | null; name?: string | null }>(StartCollectionPayment);

export const useRefreshCollectionPayment = () =>
    useMutation<any, { token: string }>(RefreshCollectionPayment);
