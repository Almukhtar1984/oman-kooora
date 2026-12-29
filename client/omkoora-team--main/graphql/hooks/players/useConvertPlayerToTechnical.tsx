import { MutationTuple, useMutation } from "@apollo/client";
import { ConvertPlayerToTechnical } from "../../"

interface VariableProps {
    idPlayer: string;
    classification: string;
    membership_date: string | null;
    membership_date_end: string | null;
}

export const useConvertPlayerToTechnical = (): MutationTuple<any, VariableProps> => {
    return useMutation<any, VariableProps>(ConvertPlayerToTechnical);
};
