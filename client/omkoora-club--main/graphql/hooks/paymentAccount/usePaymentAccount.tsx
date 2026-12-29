import { MutationTuple, useMutation, useQuery } from "@apollo/client";
import {
    EntityPaymentAccountsEnabled, MyPaymentAccount, SaveMyPaymentAccount, SetMyPaymentAccountActive, TestMyPaymentAccount,
} from "../../queries/paymentAccount";

export type GatewayMode = "test" | "live";

export const useMyPaymentAccount = () =>
    useQuery<any>(MyPaymentAccount, { fetchPolicy: "cache-and-network" });

export const useSaveMyPaymentAccount = (): MutationTuple<any, { content: Record<string, string> & { mode: GatewayMode } }> =>
    useMutation(SaveMyPaymentAccount);

export const useSetMyPaymentAccountActive = (): MutationTuple<any, { mode: GatewayMode; active: boolean }> =>
    useMutation(SetMyPaymentAccountActive);

export const useTestMyPaymentAccount = (): MutationTuple<any, { mode: GatewayMode }> =>
    useMutation(TestMyPaymentAccount);

/** ربط حساب جهتك (النادي أو الفريق) مفعّلٌ؟ — مطفأ حتى يقول الخادم غير ذلك (وتعذّر السؤال مطفأ). */
export const useEntityPaymentAccountsEnabled = (): boolean => {
    const { data } = useQuery<any>(EntityPaymentAccountsEnabled, { fetchPolicy: "cache-and-network" });
    return Boolean(data?.entityPaymentAccountsEnabled);
};
