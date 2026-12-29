import {MutationTuple, useMutation} from "@apollo/client";
import {CreateTransfer} from "../../"


interface VariableProps {
    content: {
        status: string;
        type: string;
        id_team_from: string;
        id_team_to: string;
        id_club_to?: string | null;
        id_player: string;

        transition_type?: string;
        date_end?: string | null;
        date_start?: string | null;
        // رسوم النادي المُرسِل حين يُخرج لاعبه بنفسه إلى نادٍ آخر (اختيارية).
        fee?: number;
    };
}

export const useCreateTransfer = (): MutationTuple<any, VariableProps> => {
    return useMutation<any, VariableProps>(CreateTransfer);
};
