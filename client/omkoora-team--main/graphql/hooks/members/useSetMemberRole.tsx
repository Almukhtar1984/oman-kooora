import {useMutation} from "@apollo/client";
import {SetMemberRole} from "../../queries/members";

export const useSetMemberRole = () => {
    return useMutation(SetMemberRole);
};
