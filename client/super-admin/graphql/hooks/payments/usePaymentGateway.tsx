import { MutationTuple, useMutation, useQuery } from "@apollo/client";
import {
    PAYMENT_GATEWAY, SAVE_PAYMENT_GATEWAY, SET_ENTITY_ACCOUNTS_ENABLED, SET_PAYMENT_GATEWAY_ACTIVE, TEST_PAYMENT_GATEWAY,
} from "../../";

export type GatewayMode = "test" | "live";

interface SaveProps {
    content: {
        mode: GatewayMode;
        // ما لا يُرسل يبقى محفوظاً كما هو.
        secret_key?: string;
        public_key?: string;
        hmac_secret?: string;
        api_key?: string;
        integration_card?: string;
        integration_omannet?: string;
        id_club?: string;
    };
}

export const usePaymentGateway = () => useQuery(PAYMENT_GATEWAY, { fetchPolicy: "network-only" });

export const useSavePaymentGateway = (): MutationTuple<any, SaveProps> => useMutation<any, SaveProps>(SAVE_PAYMENT_GATEWAY);

export const useSetPaymentGatewayActive = (): MutationTuple<any, { mode: GatewayMode; active: boolean }> =>
    useMutation(SET_PAYMENT_GATEWAY_ACTIVE);

export const useTestPaymentGateway = (): MutationTuple<any, { mode: GatewayMode }> => useMutation(TEST_PAYMENT_GATEWAY);

export type LinkingKind = "club" | "team";

export const useSetEntityAccountsEnabled = (): MutationTuple<any, { kind: LinkingKind; enabled: boolean }> =>
    useMutation(SET_ENTITY_ACCOUNTS_ENABLED);
