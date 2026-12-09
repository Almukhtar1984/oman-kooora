import {MutationTuple, useMutation} from "@apollo/client";
import {DeleteMemberAttachment} from "../../"

interface VariableProps {
    id: string;
}

export const useDeleteMemberAttachment = (): MutationTuple<any, VariableProps> => {
    return useMutation<any, VariableProps>(DeleteMemberAttachment);
};
