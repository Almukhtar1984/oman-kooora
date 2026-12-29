import {MutationTuple, useMutation} from "@apollo/client";
import {AddAdminMember} from "../../"


interface VariableProps {
    content: {
        occupation: string;
        classification: string;
        membership_date: string | null;
        membership_date_end: string | null;
        user: {
            email:          string;
            password:       string;
            role:           string;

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
        id_team?: string;
    };
}

export const useAddAdminMember = (): MutationTuple<any, VariableProps> => {
    return useMutation<any, VariableProps>(AddAdminMember);
};