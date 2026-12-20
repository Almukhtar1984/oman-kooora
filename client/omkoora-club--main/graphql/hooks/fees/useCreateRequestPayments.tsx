import { MutationTuple, useMutation } from "@apollo/client";
import { CreateRequestPayments } from "../../";

interface VariableProps {
    content: {
        fee_type: string;
        amount?: number;
        note?: string;
    };
    idTeams: string[];
}

export const useCreateRequestPayments = (): MutationTuple<any, VariableProps> => {
    return useMutation<any, VariableProps>(CreateRequestPayments);
};
