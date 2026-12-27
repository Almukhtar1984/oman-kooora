import {MutationTuple, useMutation} from "@apollo/client";
import {AddPermission} from "../.."


interface VariableProps {
    content: {
        teams:      string[];
        members:      string[];
        technicals:      string[];
        players:      string[];
        transfer_players:      string[];
        loan_players:      string[];
        assembly:      string[];
        inbox:      string[];
        outbox:      string[];
        meeting:      string[];
        // ["all"] لكل الاجتماعات، أو type:<id> وcommittee:<id> وcommittees:all — لم يُرسَل = لا تغيير.
        meeting_scope?: string[];
        blogs:      string[];
        forms:      string[];
        permissions:      string[];

        complaints:      string[];
        expenses:      string[];
        leagues?:        string[];

        id_user?:   string;
    };
}

export const useAddPermission = (): MutationTuple<any, VariableProps> => {
    return useMutation<any, VariableProps>(AddPermission);
};