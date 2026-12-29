import { MutationTuple, useMutation } from "@apollo/client";
import { UpdateLoan } from "../../";

interface VariableProps {
    id: string;
    date_start: string;
    date_end: string;
}

export const useUpdateLoan = (): MutationTuple<any, VariableProps> => {
    return useMutation<any, VariableProps>(UpdateLoan);
};
