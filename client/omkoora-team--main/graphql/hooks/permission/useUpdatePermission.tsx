import {MutationTuple, useMutation} from "@apollo/client";
import {UpdatePermission} from "../.."


interface VariableProps {
    id?:          string;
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
    }
}

export const useUpdatePermission = (): MutationTuple<any, VariableProps> => {
    return useMutation<any, VariableProps>(UpdatePermission);
};