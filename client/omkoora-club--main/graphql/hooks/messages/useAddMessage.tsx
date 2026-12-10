import {MutationTuple, useMutation} from "@apollo/client";
import {AddMessage} from "../../"


interface VariableProps {
    content: {
        subject:               string;
        content:               string;
        priority:              string | null;
        logo?:                 any
        attachment?:           any
        id_club_sender:        string;
        id_team_sender:        string;
        id_team_receiver:      string | null;
        id_teams_receiver?:    string[];
        // نظام المراسلات (العميل، 2026-12-08): «حفظ كمسودة»، والرد.
        is_draft?:             boolean;
        id_parent_message?:    string | null;
    };
    // «الختم والتوقيع» عند الإرسال (العميل، 2026-12-10).
    sign?: { pin: string; withStamp: boolean } | null;
}

export const useAddMessage = (): MutationTuple<any, VariableProps> => {
    return useMutation<any, VariableProps>(AddMessage);
};