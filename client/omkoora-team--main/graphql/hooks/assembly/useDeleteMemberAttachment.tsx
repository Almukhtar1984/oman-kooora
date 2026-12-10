import {MutationTuple, useMutation} from "@apollo/client";
import {DeleteMemberAttachment, RemoveMemberDocument} from "../../"

interface VariableProps {
    id: string;
}

export const useDeleteMemberAttachment = (): MutationTuple<any, VariableProps> => {
    return useMutation<any, VariableProps>(DeleteMemberAttachment);
};

export const useRemoveMemberDocument = (): MutationTuple<any, { idAssembly: string; field: string }> => {
    return useMutation<any, { idAssembly: string; field: string }>(RemoveMemberDocument);
};
