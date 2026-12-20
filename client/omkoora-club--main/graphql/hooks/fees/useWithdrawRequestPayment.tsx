import { MutationTuple, useMutation } from "@apollo/client";
import { WithdrawRequestPayment } from "../../";

interface VariableProps {
    id: string;
    reason?: string;
}

export const useWithdrawRequestPayment = (): MutationTuple<any, VariableProps> => {
    return useMutation<any, VariableProps>(WithdrawRequestPayment);
};
