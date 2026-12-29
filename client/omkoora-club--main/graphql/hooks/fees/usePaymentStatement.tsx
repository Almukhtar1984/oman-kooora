import { LazyQueryResultTuple, useLazyQuery } from "@apollo/client";
import { PaymentStatement } from "../../";

export type StatementMode = "live" | "test";

export const usePaymentStatement = (): LazyQueryResultTuple<any, { mode: StatementMode }> => {
    return useLazyQuery<any, { mode: StatementMode }>(PaymentStatement);
};
