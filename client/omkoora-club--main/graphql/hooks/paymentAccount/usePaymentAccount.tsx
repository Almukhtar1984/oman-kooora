import { MutationTuple, useMutation, useQuery } from "@apollo/client";
import { MyPaymentAccount, SaveMyPaymentAccount, SetMyPaymentAccountActive, TestMyPaymentAccount } from "../../queries/paymentAccount";

export type GatewayMode = "test" | "live";

export const useMyPaymentAccount = () =>
    useQuery<any>(MyPaymentAccount, { fetchPolicy: "cache-and-network" });

export const useSaveMyPaymentAccount = (): MutationTuple<any, { content: Record<string, string> & { mode: GatewayMode } }> =>
    useMutation(SaveMyPaymentAccount);

export const useSetMyPaymentAccountActive = (): MutationTuple<any, { mode: GatewayMode; active: boolean }> =>
    useMutation(SetMyPaymentAccountActive);

export const useTestMyPaymentAccount = (): MutationTuple<any, { mode: GatewayMode }> =>
    useMutation(TestMyPaymentAccount);
