import {MutationTuple, useMutation} from "@apollo/client";
import {UpdateTechnical} from "../../"


interface VariableProps {
    id?:          string;
    idPerson?:          string;
    content: {
        occupation: string;
        classification: string;
        membership_date: string | null;
        membership_date_end: string | null;
        paid: boolean;

        testimony_experience?: any;
        person: {
            first_name: string;
            second_name: string;
            third_name: string;
            tribe: string;
            phone: string;
            card_number: string;
            date_birth: string | null;
        }
    }
}

export const useUpdateTechnical = (): MutationTuple<any, VariableProps> => {
    return useMutation<any, VariableProps>(UpdateTechnical);
};