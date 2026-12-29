import {MutationTuple, useMutation} from "@apollo/client";
import {AddPlayer} from "../../"


interface VariableProps {
    content: {
        activity: string;
        player_center: string;
        job: string;
        type: number;
        nationalID?: any;
        nationalIDBack?: any;
        parentApproval?: any;

        class?: string;

        person: {
            first_name: string;
            second_name: string;
            third_name: string;
            tribe: string;
            phone: string;
            card_number: string;
            date_birth: string | null;
        }
        id_team?: string;
    };
}

export const useAddPlayer = (): MutationTuple<any, VariableProps> => {
    return useMutation<any, VariableProps>(AddPlayer);
};
