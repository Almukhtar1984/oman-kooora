import { MutationTuple, useMutation } from "@apollo/client";
import { UpdateRequestPaymentAmount } from "../../";

interface VariableProps {
    id: string;
    amount: number;
    reason: string;
}

export const useUpdateRequestPaymentAmount = (): MutationTuple<any, VariableProps> =>
    useMutation<any, VariableProps>(UpdateRequestPaymentAmount);
